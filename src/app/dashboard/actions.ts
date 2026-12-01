"use server";

import { and, count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { expenses, invoices, leaseCharges, leases, messageLogs, occupants, planRequests, organizations, properties, units } from "@/db/schema";
import { requireOwner, requireSession } from "@/lib/auth";
import { orgPlan, PLANS } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { normalizePhone, todayJakarta } from "@/lib/billing";
import * as manage from "@/lib/services/manage";
import * as waQueueService from "@/lib/services/wa-queue";
import { DAILY_CAP_MAX, DAILY_CAP_MIN } from "@/lib/wa-rules";
import { cancelInvoices, deliverInvoiceMessage, generateDueInvoices, markInvoicePaid, sendDueReminders } from "@/lib/services/invoices";

const rupiah = z.coerce.number().int().min(0).max(1_000_000_000);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid");

/** Hasil server action form tambah: error ditampilkan di form, ok memicu reset + pesan sukses. */
export type ActionState = manage.ActionState;

function back(path: string, msg: { ok?: string; error?: string }): never {
  const q = new URLSearchParams(msg as Record<string, string>).toString();
  redirect(`${path}?${q}`);
}

// ---------- Kepemilikan data (multi-tenant) ----------
async function ownedLease(orgId: string, leaseId: string) {
  const l = await db.query.leases.findFirst({ where: eq(leases.id, leaseId), with: { unit: { with: { property: true } } } });
  return l && l.unit.property.organizationId === orgId ? l : null;
}
async function ownedInvoice(orgId: string, invoiceId: string) {
  return db.query.invoices.findFirst({ where: and(eq(invoices.id, invoiceId), eq(invoices.organizationId, orgId)) });
}

// ---------- Properti & kamar ----------
export async function createProperty(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await requireOwner();
  return manage.createProperty(s.organizationId, form);
}

export async function createUnits(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await requireOwner();
  return manage.createUnits(s.organizationId, form);
}


export async function deleteUnit(form: FormData) {
  const s = await requireOwner();
  const unit = await manage.ownedUnit(s.organizationId, String(form.get("unitId")));
  if (!unit) back("/dashboard/properties", { error: "Kamar tidak ditemukan" });
  if (unit.leases.some((l) => l.status === "ACTIVE")) back("/dashboard/properties", { error: "Kamar masih ada penghuninya" });
  await db.delete(units).where(eq(units.id, unit.id));
  revalidatePath("/dashboard", "layout");
  back("/dashboard/properties", { ok: "Kamar dihapus" });
}

// ---------- Penghuni & sewa ----------

export async function createLease(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await requireSession();
  return manage.createLease(s.organizationId, form);
}

export async function endLease(form: FormData) {
  const s = await requireSession();
  const lease = await ownedLease(s.organizationId, String(form.get("leaseId")));
  if (!lease) back("/dashboard/occupants", { error: "Data sewa tidak ditemukan" });
  await db.update(leases).set({ status: "ENDED", endDate: todayJakarta() }).where(eq(leases.id, lease.id));
  revalidatePath("/dashboard", "layout");
  back("/dashboard/occupants", { ok: "Penghuni ditandai keluar. Kamar kembali kosong." });
}

// ---------- Nomor WhatsApp penghuni ----------
const ownedOccupant = (orgId: string, occupantId: string) =>
  db.query.occupants.findFirst({ where: and(eq(occupants.id, occupantId), eq(occupants.organizationId, orgId)) });

export async function updateOccupantPhone(form: FormData) {
  const s = await requireSession();
  const occupant = await ownedOccupant(s.organizationId, String(form.get("occupantId")));
  if (!occupant) back("/dashboard/occupants", { error: "Penghuni tidak ditemukan" });
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  if (!phone) back("/dashboard/occupants", { error: "Nomor WhatsApp tidak valid" });
  if (phone === occupant.phone) back("/dashboard/occupants", { error: "Nomor sama dengan yang tersimpan" });
  await db.update(occupants).set({ phone, waInvalidPhone: null }).where(eq(occupants.id, occupant.id));
  await waQueueService.cancelQueued(s.organizationId, "Nomor penghuni diganti.", occupant.phone);
  revalidatePath("/dashboard", "layout");
  back("/dashboard/occupants", { ok: `Nomor ${occupant.name} diperbarui` });
}

/** Koreksi bila nomor ternyata aktif di WhatsApp (salah deteksi). */
export async function clearInvalidNumber(form: FormData) {
  const s = await requireSession();
  const occupant = await ownedOccupant(s.organizationId, String(form.get("occupantId")));
  if (!occupant) back("/dashboard/occupants", { error: "Penghuni tidak ditemukan" });
  await db.update(occupants).set({ waInvalidPhone: null }).where(and(eq(occupants.organizationId, s.organizationId), eq(occupants.phone, occupant.phone)));
  revalidatePath("/dashboard", "layout");
  back("/dashboard/occupants", { ok: `Tanda nomor tidak valid untuk ${occupant.name} dihapus` });
}

// ---------- WhatsApp lewat ekstensi browser ----------
export async function updateWaDailyCap(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await requireOwner();
  const p = z.coerce.number().int().min(DAILY_CAP_MIN).max(DAILY_CAP_MAX).safeParse(form.get("dailyCap"));
  if (!p.success) return { error: `Batas harian harus ${DAILY_CAP_MIN}–${DAILY_CAP_MAX} pesan` };
  await db.update(organizations).set({ waDailyCap: p.data }).where(eq(organizations.id, s.organizationId));
  revalidatePath("/dashboard/whatsapp");
  return { ok: "Batas harian disimpan" };
}

export async function cancelWaQueue() {
  const s = await requireOwner();
  const n = await waQueueService.cancelQueued(s.organizationId);
  revalidatePath("/dashboard", "layout");
  back("/dashboard/whatsapp", { ok: `${n} pesan di antrean dibatalkan` });
}

export async function disableWaExtension() {
  const s = await requireOwner();
  const n = await waQueueService.disableExtension(s.organizationId);
  revalidatePath("/dashboard", "layout");
  back("/dashboard/whatsapp", { ok: `Mode ekstensi dimatikan, ${n} pesan di antrean dibatalkan` });
}

// ---------- Tagihan ----------
export async function markPaidManual(form: FormData) {
  const s = await requireSession();
  const inv = await ownedInvoice(s.organizationId, String(form.get("invoiceId")));
  const method = form.get("method") === "CASH" ? "CASH" : "TRANSFER";
  if (!inv || inv.status !== "UNPAID") back("/dashboard/invoices", { error: "Tagihan tidak bisa ditandai lunas" });
  await markInvoicePaid({ invoiceId: inv.id, amount: inv.total, method, note: `Ditandai oleh ${s.name}` });
  revalidatePath("/dashboard", "layout");
  back("/dashboard/invoices", { ok: `${inv.number} ditandai lunas` });
}

export async function resendInvoice(form: FormData) {
  const s = await requireSession();
  const inv = await ownedInvoice(s.organizationId, String(form.get("invoiceId")));
  if (!inv || inv.status !== "UNPAID") back("/dashboard/invoices", { error: "Tagihan tidak ditemukan" });
  const r = await deliverInvoiceMessage(inv.id, "INVOICE");
  const done = r?.queued ? "Tagihan masuk antrean ekstensi WhatsApp" : "Tagihan dikirim ulang via WhatsApp";
  back("/dashboard/invoices", r?.ok ? { ok: done } : { error: `Gagal kirim WA: ${r?.error ?? "?"}` });
}

/** Kirim ulang pesan WA yang gagal dari halaman Log WhatsApp. */
export async function retryMessage(form: FormData) {
  const s = await requireSession();
  const rt = String(form.get("returnTo") ?? "");
  const base = rt.startsWith("/dashboard/messages") && !rt.includes("//") ? rt : "/dashboard/messages";
  const goto = (msg: { ok?: string; error?: string }): never => {
    const [path, qs] = base.split("?");
    const q = new URLSearchParams(qs ?? "");
    q.delete("ok"); q.delete("error");
    for (const [k, v] of Object.entries(msg)) if (v) q.set(k, v);
    redirect(`${path}?${q}`);
  };
  const log = await db.query.messageLogs.findFirst({
    where: and(eq(messageLogs.id, String(form.get("logId"))), eq(messageLogs.organizationId, s.organizationId)),
  });
  if (!log?.invoiceId) goto({ error: "Pesan tidak ditemukan" });
  const inv = await ownedInvoice(s.organizationId, log!.invoiceId!);
  if (!inv) goto({ error: "Tagihan terkait tidak ditemukan" });
  if (log!.kind === "RECEIPT" ? inv!.status !== "PAID" : inv!.status !== "UNPAID") {
    goto({ error: inv!.status === "PAID" ? "Tagihan sudah lunas, tidak perlu dikirim ulang" : "Status tagihan sudah berubah" });
  }
  const r = await deliverInvoiceMessage(inv!.id, log!.kind);
  revalidatePath("/dashboard/messages");
  const done = r?.queued ? "Pesan masuk antrean ekstensi WhatsApp" : "Pesan dikirim ulang via WhatsApp";
  goto(r?.ok ? { ok: done } : { error: `Gagal kirim WA: ${r?.error ?? "?"}` });
}

export async function cancelInvoice(form: FormData) {
  const s = await requireOwner();
  await cancelInvoices(s.organizationId, [String(form.get("invoiceId"))]);
  revalidatePath("/dashboard", "layout");
  back("/dashboard/invoices", { ok: "Tagihan dibatalkan" });
}

export async function runBillingNow() {
  const s = await requireOwner();
  const r = await generateDueInvoices(todayJakarta(), s.organizationId, { force: true });
  revalidatePath("/dashboard", "layout");
  back("/dashboard/invoices", { ok: `${r.invoicesCreated} tagihan baru dibuat` });
}

// ---------- Jadwal pengiriman otomatis ----------
const scheduleSchema = z.object({
  invoiceLeadDays: z.coerce.number().int().min(0, "Hari kirim tagihan tidak valid").max(30, "Maksimal 30 hari sebelumnya"),
  sendHour: z.coerce.number().int().min(0).max(23, "Jam kirim tidak valid"),
});

export async function updateSchedule(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await requireOwner();
  const current = await db.query.organizations.findFirst({ where: eq(organizations.id, s.organizationId) });
  if (!orgPlan(current).customSchedule) return { error: "Mengatur jadwal sendiri tersedia di paket Mulai ke atas. Paket Gratis memakai jadwal standar." };
  const p = scheduleSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const offsets = [...new Set(form.getAll("reminderOffsets").map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 60).sort((a, b) => a - b);
  const autoReminder = form.get("autoReminder") === "on";
  if (autoReminder && offsets.length === 0) return { error: "Pilih minimal satu hari pengingat, atau matikan pengingat otomatis" };
  if (offsets.length > 10) return { error: "Maksimal 10 hari pengingat" };
  await db
    .update(organizations)
    .set({
      autoInvoice: form.get("autoInvoice") === "on",
      invoiceLeadDays: p.data.invoiceLeadDays,
      autoReminder,
      reminderOffsets: offsets.length ? offsets : [0, 3, 7, 14],
      autoReceipt: form.get("autoReceipt") === "on",
      sendHour: p.data.sendHour,
    })
    .where(eq(organizations.id, s.organizationId));
  revalidatePath("/dashboard", "layout");
  return { ok: "Jadwal pengiriman disimpan" };
}

/** Jalankan penjadwalan sekarang untuk usaha ini (tanpa menunggu jam kirim / cron). */
export async function runScheduleNow() {
  const s = await requireOwner();
  const today = todayJakarta();
  const g = await generateDueInvoices(today, s.organizationId);
  const r = await sendDueReminders(today, s.organizationId);
  revalidatePath("/dashboard", "layout");
  back("/dashboard/settings", { ok: `Selesai: ${g.invoicesCreated} tagihan dibuat, ${r.remindersSent} pengingat diproses` });
}

// ---------- Pengajuan upgrade paket ----------
const upgradeSchema = z.object({
  plan: z.enum(["STARTER", "PRO"]),
  period: z.enum(["MONTHLY", "YEARLY"]),
  note: z.string().trim().max(300, "Catatan maksimal 300 karakter").optional(),
});

export async function requestUpgrade(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await requireOwner();
  const p = upgradeSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const lim = await rateLimit(`upgrade:${s.organizationId}`, 5, 86_400);
  if (!lim.ok) return { error: "Terlalu banyak pengajuan hari ini. Coba lagi besok atau hubungi kami." };
  const pending = await db.query.planRequests.findFirst({
    where: and(eq(planRequests.organizationId, s.organizationId), eq(planRequests.status, "PENDING")),
  });
  if (pending) return { error: "Kamu masih punya pengajuan yang menunggu. Tunggu konfirmasi dari tim kami." };
  const plan = PLANS[p.data.plan];
  await db.insert(planRequests).values({
    organizationId: s.organizationId,
    requestedPlan: p.data.plan,
    period: p.data.period,
    amount: p.data.period === "YEARLY" ? plan.priceYearly : plan.priceMonthly,
    note: p.data.note || null,
  });
  revalidatePath("/dashboard/billing");
  return { ok: "Pengajuan terkirim. Tim kami akan menghubungi lewat WhatsApp untuk pembayaran." };
}

// ---------- Pengeluaran ----------
export async function createExpense(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await requireOwner();
  return manage.createExpense(s.organizationId, form);
}

export async function deleteExpense(form: FormData) {
  const s = await requireOwner();
  await db.delete(expenses).where(and(eq(expenses.id, String(form.get("expenseId"))), eq(expenses.organizationId, s.organizationId)));
  revalidatePath("/dashboard", "layout");
  // Kembali ke filter yang sedang dipakai (hanya path internal /dashboard/expenses).
  const rt = String(form.get("returnTo") ?? "");
  const path = rt.startsWith("/dashboard/expenses") && !rt.includes("//") ? rt.split("?")[0] : "/dashboard/expenses";
  const q = new URLSearchParams(rt.includes("?") && path === rt.split("?")[0] ? rt.split("?")[1] : "");
  q.delete("ok"); q.delete("error");
  q.set("ok", "Pengeluaran dihapus");
  redirect(`${path}?${q}`);
}
