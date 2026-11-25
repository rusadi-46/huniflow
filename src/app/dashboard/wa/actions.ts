"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { invoices, organizations } from "@/db/schema";
import { requireOwner, requireSession } from "@/lib/auth";
import { daysBetween, todayJakarta } from "@/lib/billing";
import { rateLimit } from "@/lib/rate-limit";
import { deliverInvoiceMessage } from "@/lib/services/invoices";
import { markManualSent, pushManualQueueToGateway, skipManual } from "@/lib/services/wa";
import { gatewayLogout, gatewayStart, isGatewayConfigured } from "@/lib/wa-gateway";

const BULK_MAX = 100;

function back(path: string, msg: { ok?: string; error?: string }): never {
  redirect(`${path}?${new URLSearchParams(msg as Record<string, string>)}`);
}
const ids = (form: FormData, key = "ids") =>
  [...new Set(form.getAll(key).map(String).filter((x) => x && x.length <= 100))].slice(0, 500);

// ---------- Pengaturan channel ----------
export async function setWaChannel(form: FormData) {
  const s = await requireOwner();
  const ch = z.enum(["PLATFORM", "MANUAL", "GATEWAY"]).safeParse(form.get("channel"));
  if (!ch.success) back("/dashboard/settings", { error: "Pilihan cara kirim tidak valid" });
  if (ch.data === "GATEWAY" && !isGatewayConfigured()) {
    back("/dashboard/settings", { error: "WA Web otomatis belum dipasang di server (WA_GATEWAY_URL kosong)" });
  }
  await db.update(organizations).set({ waChannel: ch.data }).where(eq(organizations.id, s.organizationId));
  revalidatePath("/dashboard", "layout");
  const label = { PLATFORM: "Nomor HuniFlow", MANUAL: "Kirim manual lewat HP", GATEWAY: "WA Web otomatis" }[ch.data];
  back("/dashboard/settings", { ok: `Cara kirim WhatsApp diubah: ${label}` });
}

export async function connectGateway() {
  const s = await requireOwner();
  try {
    await gatewayStart(s.organizationId);
  } catch (e) {
    back("/dashboard/settings", { error: `Gagal menghubungi WA Web: ${e instanceof Error ? e.message : e}` });
  }
  redirect("/dashboard/settings?wa=connect#wa");
}

export async function disconnectGateway() {
  const s = await requireOwner();
  try {
    await gatewayLogout(s.organizationId);
  } catch (e) {
    back("/dashboard/settings", { error: `Gagal memutus WA Web: ${e instanceof Error ? e.message : e}` });
  }
  back("/dashboard/settings", { ok: "WhatsApp diputus dari HuniFlow" });
}

// ---------- Antrean kirim manual ----------
/** Dipanggil dari tombol "Kirim via WA" setelah aplikasi WhatsApp dibuka. */
export async function markSent(messageIds: string[]): Promise<{ count: number }> {
  const s = await requireSession();
  const count = await markManualSent(s.organizationId, messageIds.slice(0, 500));
  revalidatePath("/dashboard", "layout");
  return { count };
}



export async function sendQueueViaGateway() {
  const s = await requireOwner();
  if (!isGatewayConfigured()) back("/dashboard/wa", { error: "WA Web otomatis belum dipasang" });
  const r = await pushManualQueueToGateway(s.organizationId);
  revalidatePath("/dashboard", "layout");
  back(
    "/dashboard/wa",
    r.queued === r.total
      ? { ok: `${r.queued} pesan diserahkan ke WA Web. Terkirim bertahap di belakang layar.` }
      : { error: `Hanya ${r.queued} dari ${r.total} pesan diserahkan. Cek koneksi WA Web di Pengaturan.` },
  );
}

// ---------- Kirim massal dari halaman Tagihan ----------
export async function bulkSendInvoices(form: FormData) {
  const s = await requireSession();
  const rl = await rateLimit(`bulk-wa:${s.organizationId}`, 20, 60 * 60);
  if (!rl.ok) back("/dashboard/invoices", { error: "Terlalu sering kirim massal. Coba lagi nanti." });

  const all = form.get("scope") === "all";
  const chosen = ids(form, "invoiceIds");
  if (!all && chosen.length === 0) back("/dashboard/invoices", { error: "Pilih minimal satu tagihan" });

  const rows = await db.query.invoices.findMany({
    where: and(
      eq(invoices.organizationId, s.organizationId),
      eq(invoices.status, "UNPAID"),
      all ? undefined : inArray(invoices.id, chosen),
    ),
    orderBy: [asc(invoices.dueDate)],
    limit: BULK_MAX + 1,
  });
  if (rows.length === 0) back("/dashboard/invoices", { error: "Tidak ada tagihan belum bayar yang dipilih" });
  if (rows.length > BULK_MAX) back("/dashboard/invoices", { error: `Maksimal ${BULK_MAX} tagihan sekali kirim. Pilih sebagian dulu.` });

  // Satu penghuni dengan beberapa tagihan cukup dapat 1 pesan (tagihan terbaru).
  const today = todayJakarta();
  const latestPerLease = new Map<string, (typeof rows)[number]>();
  for (const r of rows) latestPerLease.set(r.leaseId, r);

  let sent = 0, queued = 0, failed = 0;
  let channel: string | undefined;
  for (const inv of latestPerLease.values()) {
    const overdue = daysBetween(inv.dueDate, today);
    const r = overdue > 0
      ? await deliverInvoiceMessage(inv.id, "REMINDER", { daysOverdue: overdue })
      : await deliverInvoiceMessage(inv.id, "INVOICE");
    channel = r?.channel;
    if (!r?.ok) failed++;
    else if (r.queued) queued++;
    else sent++;
  }
  revalidatePath("/dashboard", "layout");

  if (queued > 0 && channel === "MANUAL") {
    back("/dashboard/wa", { ok: `${queued} pesan siap dikirim. Tekan "Mulai kirim" lalu kirim satu per satu di WhatsApp.` });
  }
  const parts = [sent && `${sent} terkirim`, queued && `${queued} sedang dikirim lewat WA Web`, failed && `${failed} gagal`].filter(Boolean);
  back("/dashboard/invoices", failed && !sent && !queued ? { error: `Semua gagal dikirim (${failed}). Cek Log WhatsApp.` } : { ok: parts.join(", ") });
}

/** Versi untuk tombol "Lewati" di mode kirim berurutan (dipanggil dari client). */
export async function skip(messageIds: string[]): Promise<{ count: number }> {
  const s = await requireSession();
  const count = await skipManual(s.organizationId, messageIds.slice(0, 500), s.name);
  revalidatePath("/dashboard", "layout");
  return { count };
}
