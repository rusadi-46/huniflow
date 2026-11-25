// Pengiriman pesan WhatsApp sesuai channel pilihan usaha + antrean kirim manual.
import { and, eq, inArray, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { messageLogs } from "@/db/schema";
import { gatewayEnqueue, isGatewayConfigured } from "@/lib/wa-gateway";
import { sendWhatsApp, type SendResult } from "@/lib/whatsapp";

export type WaChannel = "PLATFORM" | "MANUAL" | "GATEWAY";
export type Kind = "INVOICE" | "REMINDER" | "RECEIPT";

export interface DispatchResult extends SendResult {
  /** true = belum terkirim saat ini (masuk antrean manual / antrean gateway). */
  queued?: boolean;
  channel: WaChannel;
}

interface Msg {
  organizationId: string;
  channel: WaChannel;
  invoiceId: string;
  kind: Kind;
  to: string;
  body: string;
}

/**
 * Pesan tagihan/pengingat yang belum terkirim untuk tagihan yang sama sudah usang begitu ada pesan baru
 * (isinya sama-sama menagih), jadi dibuang agar antrean tidak menumpuk.
 */
async function dropStalePending(invoiceId: string, kind: Kind) {
  if (kind === "RECEIPT") return;
  await db
    .delete(messageLogs)
    .where(and(eq(messageLogs.invoiceId, invoiceId), eq(messageLogs.pending, true), ne(messageLogs.kind, "RECEIPT")));
}

async function queueManual(m: Msg, note?: string): Promise<DispatchResult> {
  await dropStalePending(m.invoiceId, m.kind);
  await db.insert(messageLogs).values({ ...m, channel: "MANUAL", ok: false, pending: true, error: note });
  return { ok: true, queued: true, channel: "MANUAL" };
}

export async function dispatchMessage(m: Msg): Promise<DispatchResult> {
  if (m.channel === "MANUAL") return queueManual(m);

  if (m.channel === "GATEWAY") {
    if (!isGatewayConfigured()) return queueManual(m, "WA Web otomatis belum dipasang, kirim manual");
    await dropStalePending(m.invoiceId, m.kind);
    const [row] = await db
      .insert(messageLogs)
      .values({ ...m, channel: "GATEWAY", ok: false, pending: true })
      .returning({ id: messageLogs.id });
    try {
      await gatewayEnqueue(m.organizationId, { messageId: row.id, to: m.to, text: m.body });
      return { ok: true, queued: true, channel: "GATEWAY" };
    } catch (e) {
      // Gateway mati / WA belum tersambung: jangan hilang, pindahkan ke antrean manual.
      const error = `WA Web: ${e instanceof Error ? e.message : String(e)}. Kirim manual`;
      await db.update(messageLogs).set({ channel: "MANUAL", error }).where(eq(messageLogs.id, row.id));
      return { ok: true, queued: true, channel: "MANUAL" };
    }
  }

  const result = await sendWhatsApp(m.to, m.body);
  await db.insert(messageLogs).values({
    ...m,
    channel: "PLATFORM",
    ok: result.ok,
    error: result.error,
    sentAt: result.ok ? new Date() : null,
  });
  return { ...result, channel: "PLATFORM" };
}

/** Tagihan sudah lunas/batal: pesan tagihan & pengingat yang belum terkirim tidak relevan lagi. */
export async function clearPendingForInvoices(invoiceIds: string[]) {
  if (invoiceIds.length === 0) return;
  await db
    .delete(messageLogs)
    .where(and(inArray(messageLogs.invoiceId, invoiceIds), eq(messageLogs.pending, true), ne(messageLogs.kind, "RECEIPT")));
}

/** Hasil kirim dari wa-gateway. Gagal => dipindah ke antrean manual supaya pemilik bisa kirim sendiri. */
export async function applyGatewayResult(messageId: string, r: { ok: boolean; error?: string }) {
  const where = and(eq(messageLogs.id, messageId), eq(messageLogs.pending, true), eq(messageLogs.channel, "GATEWAY"));
  const set = r.ok
    ? { pending: false, ok: true, error: null, sentAt: new Date() }
    : { channel: "MANUAL" as const, error: `WA Web gagal: ${r.error ?? "tidak diketahui"}. Kirim manual` };
  const updated = await db.update(messageLogs).set(set).where(where).returning({ id: messageLogs.id });
  return updated.length > 0;
}

/** Pemilik sudah menekan Kirim di WhatsApp untuk pesan antrean manual. */
export async function markManualSent(organizationId: string, ids: string[]) {
  if (ids.length === 0) return 0;
  const rows = await db
    .update(messageLogs)
    .set({ pending: false, ok: true, error: null, sentAt: new Date(), channel: "MANUAL" })
    .where(and(eq(messageLogs.organizationId, organizationId), inArray(messageLogs.id, ids), eq(messageLogs.pending, true)))
    .returning({ id: messageLogs.id });
  return rows.length;
}

/** Lewati pesan antrean (tidak jadi dikirim). Tetap tercatat di log sebagai tidak terkirim. */
export async function skipManual(organizationId: string, ids: string[], by: string) {
  if (ids.length === 0) return 0;
  const rows = await db
    .update(messageLogs)
    .set({ pending: false, ok: false, error: `Dilewati oleh ${by}` })
    .where(and(eq(messageLogs.organizationId, organizationId), inArray(messageLogs.id, ids), eq(messageLogs.pending, true)))
    .returning({ id: messageLogs.id });
  return rows.length;
}

/** Kirim ulang isi antrean manual lewat WA Web otomatis (bulk). */
export async function pushManualQueueToGateway(organizationId: string, limit = 200) {
  const rows = await db.query.messageLogs.findMany({
    where: and(eq(messageLogs.organizationId, organizationId), eq(messageLogs.pending, true), eq(messageLogs.channel, "MANUAL")),
    orderBy: (m, { asc }) => asc(m.createdAt),
    limit,
  });
  let queued = 0;
  for (const r of rows) {
    await db.update(messageLogs).set({ channel: "GATEWAY", error: null }).where(eq(messageLogs.id, r.id));
    try {
      await gatewayEnqueue(organizationId, { messageId: r.id, to: r.to, text: r.body });
      queued++;
    } catch (e) {
      await db
        .update(messageLogs)
        .set({ channel: "MANUAL", error: `WA Web: ${e instanceof Error ? e.message : String(e)}. Kirim manual` })
        .where(eq(messageLogs.id, r.id));
      break; // gateway bermasalah, hentikan sisanya
    }
  }
  return { queued, total: rows.length };
}

/** Pesan GATEWAY yang tidak dilaporkan balik dalam 2 jam (gateway mati/restart) dipindah ke antrean manual. */
export async function requeueStaleGateway(organizationId: string, olderThanMin = 120) {
  const cutoff = new Date(Date.now() - olderThanMin * 60_000);
  await db
    .update(messageLogs)
    .set({ channel: "MANUAL", error: "WA Web tidak melapor hasil kirim. Kirim manual" })
    .where(
      and(
        eq(messageLogs.organizationId, organizationId),
        eq(messageLogs.pending, true),
        eq(messageLogs.channel, "GATEWAY"),
        lt(messageLogs.createdAt, cutoff),
      ),
    );
}
