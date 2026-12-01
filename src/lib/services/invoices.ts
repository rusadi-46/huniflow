// Operasi tagihan yang menyentuh database: generate, kirim, ingatkan, tandai lunas.
import { and, desc, eq, inArray, isNull, lt, lte, or } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { invoiceItems, invoices, leases, messageLogs, organizations, payments } from "@/db/schema";
import {
  addDaysStr,
  daysBetween,
  invoiceNumber,
  isReminderDue,
  planInvoices,
  todayJakarta,
} from "@/lib/billing";
import { invoiceMessage, receiptMessage, reminderMessage } from "@/lib/messages";
import { effectiveSchedule } from "@/lib/plans";
import { createPaymentLink, isGatewayEnabled } from "@/lib/payment";
import { enqueueMessage } from "@/lib/services/wa-queue";
import { INVALID_NUMBER_ERROR, isInvalidNumber } from "@/lib/wa-rules";
import { sendWhatsApp, type SendResult } from "@/lib/whatsapp";

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const payPageUrl = (token: string) => `${appUrl()}/pay/${token}`;

const MAX_LEAD_DAYS = 30;

/**
 * Buat semua tagihan yang sudah waktunya (H-n sesuai pengaturan usaha), lalu kirim via WhatsApp.
 * `force` = dipicu manual oleh pemilik: abaikan sakelar "tagihan otomatis".
 */
export async function generateDueInvoices(today = todayJakarta(), organizationId?: string, opts: { force?: boolean } = {}) {
  const horizon = addDaysStr(today, MAX_LEAD_DAYS);
  const all = await db.query.leases.findMany({
    where: and(eq(leases.status, "ACTIVE"), lte(leases.nextBillDate, horizon)),
    with: { extraCharges: true, unit: { with: { property: { with: { organization: true } } } } },
  });
  const due = all.filter((l) => {
    const org = l.unit.property.organization;
    if (organizationId && org.id !== organizationId) return false;
    if (!opts.force && !org.autoInvoice) return false;
    return l.nextBillDate <= addDaysStr(today, effectiveSchedule(org).invoiceLeadDays);
  });

  let created = 0;
  for (const lease of due) {
    const plan = planInvoices(
      {
        startDate: lease.startDate,
        endDate: lease.endDate,
        nextBillDate: lease.nextBillDate,
        cycle: lease.cycle,
        rentAmount: lease.rentAmount,
        extraCharges: lease.extraCharges,
      },
      today,
      effectiveSchedule(lease.unit.property.organization).invoiceLeadDays,
    );

    const newIds = await db.transaction(async (tx) => {
      // Kunci optimistik: hanya proses jika nextBillDate belum diubah proses lain.
      const moved = await tx
        .update(leases)
        .set({
          nextBillDate: plan.nextBillDate,
          ...(lease.endDate && plan.nextBillDate > lease.endDate ? { status: "ENDED" as const } : {}),
        })
        .where(and(eq(leases.id, lease.id), eq(leases.nextBillDate, lease.nextBillDate)))
        .returning({ id: leases.id });
      if (moved.length === 0) return [];

      const ids: string[] = [];
      for (const p of plan.invoices) {
        const [row] = await tx
          .insert(invoices)
          .values({
            organizationId: lease.unit.property.organizationId,
            leaseId: lease.id,
            number: invoiceNumber(p.periodStart, randomBytes(3).toString("hex")),
            periodStart: p.periodStart,
            periodEnd: p.periodEnd,
            dueDate: p.dueDate,
            total: p.total,
            publicToken: randomBytes(18).toString("base64url"),
          })
          .onConflictDoNothing({ target: [invoices.leaseId, invoices.periodStart] })
          .returning({ id: invoices.id });
        if (!row) continue;
        await tx.insert(invoiceItems).values(p.items.map((i) => ({ label: i.label, amount: i.amount, invoiceId: row.id })));
        ids.push(row.id);
      }
      return ids;
    });

    created += newIds.length;
    // Saat mengejar beberapa periode sekaligus, kirim WA untuk yang terbaru saja (hindari spam).
    const latest = newIds.at(-1);
    if (latest) await deliverInvoiceMessage(latest, "INVOICE");
  }
  return { leasesChecked: due.length, invoicesCreated: created };
}

/** Kirim pengingat untuk tagihan belum lunas sesuai hari pengingat yang dipilih tiap usaha. */
export async function sendDueReminders(today = todayJakarta(), organizationId?: string) {
  const orgs = await db.query.organizations.findMany({
    where: organizationId ? eq(organizations.id, organizationId) : undefined,
  });
  const active = new Map(orgs.filter((o) => o.autoReminder).map((o) => [o.id, o]));
  if (active.size === 0) return { unpaidChecked: 0, remindersSent: 0 };
  const unpaid = (
    await db.query.invoices.findMany({
      where: and(eq(invoices.status, "UNPAID"), lte(invoices.dueDate, today), inArray(invoices.organizationId, [...active.keys()])),
      with: { lease: true },
      orderBy: [desc(invoices.dueDate)],
    })
  );

  // Satu pengingat per penghuni: untuk tagihan terbaru, sekaligus menyebut total tunggakan.
  const byOccupant = new Map<string, typeof unpaid>();
  for (const inv of unpaid) {
    const list = byOccupant.get(inv.lease.occupantId) ?? [];
    list.push(inv);
    byOccupant.set(inv.lease.occupantId, list);
  }

  let sent = 0;
  for (const group of byOccupant.values()) {
    const due = group.some((inv) =>
      isReminderDue(
        inv.dueDate,
        today,
        inv.lastRemindedAt ? todayJakarta(inv.lastRemindedAt) : null,
        effectiveSchedule(active.get(inv.organizationId)!).reminderOffsets,
      ),
    );
    if (!due) continue;
    const newest = group[0]; // sudah diurutkan dueDate menurun
    const r = await deliverInvoiceMessage(newest.id, "REMINDER", {
      daysOverdue: daysBetween(newest.dueDate, today),
      outstanding: group.length > 1 ? { count: group.length, total: group.reduce((s, i) => s + i.total, 0) } : undefined,
    });
    if (r?.ok) {
      sent++;
      await db
        .update(invoices)
        .set({ lastRemindedAt: new Date() })
        .where(inArray(invoices.id, group.map((i) => i.id)));
    }
  }
  return { unpaidChecked: unpaid.length, remindersSent: sent };
}

async function loadInvoice(invoiceId: string) {
  return db.query.invoices.findFirst({
    where: eq(invoices.id, invoiceId),
    with: { items: true, organization: true, lease: { with: { occupant: true, unit: { with: { property: true } } } } },
  });
}

/** Pastikan tagihan punya link bayar di payment gateway (dibuat sekali, lalu disimpan). */
export async function ensureGatewayLink(invoiceId: string): Promise<string | null> {
  if (!isGatewayEnabled()) return null;
  const inv = await loadInvoice(invoiceId);
  if (!inv || inv.status !== "UNPAID") return null;
  if (inv.gatewayUrl) return inv.gatewayUrl;
  const link = await createPaymentLink({
    externalId: inv.id,
    amount: inv.total,
    description: `${inv.number} – ${inv.lease.unit.name}, ${inv.lease.unit.property.name}`,
    customerName: inv.lease.occupant.name,
    customerPhone: inv.lease.occupant.phone,
    successUrl: payPageUrl(inv.publicToken),
  });
  await db.update(invoices).set({ gatewayRef: link.ref, gatewayUrl: link.url }).where(eq(invoices.id, inv.id));
  return link.url;
}

export async function deliverInvoiceMessage(
  invoiceId: string,
  kind: "INVOICE" | "REMINDER" | "RECEIPT",
  opts: { daysOverdue?: number; outstanding?: { count: number; total: number } } = {},
) {
  const inv = await loadInvoice(invoiceId);
  if (!inv) return;
  if (kind !== "RECEIPT") {
    try {
      await ensureGatewayLink(inv.id);
    } catch (e) {
      console.error("Gagal membuat link pembayaran", e); // pesan tetap dikirim; halaman /pay menampilkan cara bayar lain
    }
  }

  const ctx = {
    occupantName: inv.lease.occupant.name,
    propertyName: inv.lease.unit.property.name,
    unitName: inv.lease.unit.name,
    total: inv.total,
    periodStart: inv.periodStart,
    periodEnd: inv.periodEnd,
    dueDate: inv.dueDate,
    payUrl: payPageUrl(inv.publicToken),
  };
  const body =
    kind === "INVOICE"
      ? invoiceMessage(ctx)
      : kind === "REMINDER"
        ? reminderMessage(ctx, opts.daysOverdue ?? 0, opts.outstanding)
        : receiptMessage(ctx);

  const occupant = inv.lease.occupant;
  const invalid = isInvalidNumber(occupant);
  // Mode ekstensi: pesan menunggu di antrean; riwayatnya dicatat setelah ekstensi melaporkan hasil.
  if (!invalid && inv.organization.waTokenHash) {
    await enqueueMessage({ organizationId: inv.organizationId, invoiceId: inv.id, kind, to: occupant.phone, body });
    return { ok: true, queued: true } satisfies SendResult;
  }

  const result: SendResult = invalid ? { ok: false, error: INVALID_NUMBER_ERROR } : await sendWhatsApp(occupant.phone, body);
  await db.insert(messageLogs).values({
    organizationId: inv.organizationId,
    invoiceId: inv.id,
    kind,
    to: occupant.phone,
    body,
    ok: result.ok,
    error: result.error,
  });
  return result;
}

/**
 * Tandai tagihan lunas. Idempoten: webhook yang sama dikirim dua kali tidak membuat pembayaran ganda.
 * Mengembalikan true jika status berubah menjadi PAID pada panggilan ini.
 */
export async function markInvoicePaid(input: {
  invoiceId: string;
  amount: number;
  method: "GATEWAY" | "CASH" | "TRANSFER";
  gatewayRef?: string;
  note?: string;
}): Promise<boolean> {
  const changed = await db.transaction(async (tx) => {
    // Kunci dulu lewat transisi status UNPAID -> PAID (atomik). Yang kalah balapan (klik ganda,
    // webhook + manual) berhenti di sini, sehingga pembayaran tidak tercatat dua kali.
    const updated = await tx
      .update(invoices)
      .set({ status: "PAID", paidAt: new Date() })
      .where(and(eq(invoices.id, input.invoiceId), eq(invoices.status, "UNPAID")))
      .returning({ id: invoices.id });
    if (updated.length === 0) return false;
    await tx.insert(payments).values({
      invoiceId: input.invoiceId,
      amount: input.amount,
      method: input.method,
      gatewayRef: input.gatewayRef,
      note: input.note,
    });
    return true;
  });

  if (changed) {
    const inv = await db.query.invoices.findFirst({ where: eq(invoices.id, input.invoiceId), with: { organization: true } });
    if (inv?.organization.autoReceipt) await deliverInvoiceMessage(input.invoiceId, "RECEIPT");
  }
  return changed;
}

/** Batalkan tagihan (mis. salah input). */
export async function cancelInvoices(organizationId: string, ids: string[]) {
  if (ids.length === 0) return;
  await db
    .update(invoices)
    .set({ status: "CANCELLED" })
    .where(and(eq(invoices.organizationId, organizationId), inArray(invoices.id, ids), eq(invoices.status, "UNPAID")));
}

/** Jam saat ini di WIB (0-23). */
export function currentHourJakarta(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Jakarta" }).format(now)) % 24;
}

/**
 * Dipanggil cron tiap jam: proses usaha yang jam kirimnya sudah tiba dan belum diproses hari ini.
 * Tahan banting: jika satu jam terlewat, usaha diproses pada jalan cron berikutnya hari itu.
 */
export async function runScheduledJobs(now = new Date()) {
  const today = todayJakarta(now);
  const hour = currentHourJakarta(now);
  const pending = await db.query.organizations.findMany({
    where: or(isNull(organizations.scheduleLastRunOn), lt(organizations.scheduleLastRunOn, today)),
  });
  const candidates = pending.filter((o) => effectiveSchedule(o).sendHour <= hour);
  const results: { organizationId: string; generated?: unknown; reminders?: unknown; error?: string }[] = [];
  for (const org of candidates) {
    // Klaim atomik supaya dua cron yang tumpang tindih tidak mengirim ganda.
    const claimed = await db
      .update(organizations)
      .set({ scheduleLastRunOn: today })
      .where(and(eq(organizations.id, org.id), or(isNull(organizations.scheduleLastRunOn), lt(organizations.scheduleLastRunOn, today))))
      .returning({ id: organizations.id });
    if (claimed.length === 0) continue;
    try {
      results.push({
        organizationId: org.id,
        generated: await generateDueInvoices(today, org.id),
        reminders: await sendDueReminders(today, org.id),
      });
    } catch (e) {
      results.push({ organizationId: org.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { hour, organizationsProcessed: results.length, results };
}
