"use server";

import { addMonths, format, parseISO } from "date-fns";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { adminAudit, organizations, planRequests } from "@/db/schema";
import { todayJakarta } from "@/lib/billing";
import { requireAdmin } from "@/lib/admin";
import { nextExpiry, PLAN_ORDER, type PlanId } from "@/lib/plans";
import * as manage from "@/lib/services/manage";

type ActionState = manage.ActionState;

function back(msg: { ok?: string; error?: string }, returnTo?: string): never {
  const rt = returnTo?.startsWith("/admin") && !returnTo.includes("//") ? returnTo : "/admin";
  const [path, qs] = rt.split("?");
  const q = new URLSearchParams(qs ?? "");
  q.delete("ok"); q.delete("error");
  for (const [k, v] of Object.entries(msg)) if (v) q.set(k, v);
  redirect(`${path}?${q}`);
}

/** Setujui pengajuan: aktifkan paket + atur masa berlaku. Admin harus sudah memastikan pembayaran diterima. */
export async function approveRequest(form: FormData) {
  await requireAdmin();
  const rt = String(form.get("returnTo") ?? "");
  const id = String(form.get("requestId"));
  const adminNote = String(form.get("adminNote") ?? "").trim().slice(0, 300) || null;

  const result = await db.transaction(async (tx) => {
    const req = await tx.query.planRequests.findFirst({ where: eq(planRequests.id, id) });
    if (!req || req.status !== "PENDING") return "Pengajuan tidak ditemukan atau sudah diproses";
    const org = await tx.query.organizations.findFirst({ where: eq(organizations.id, req.organizationId) });
    if (!org) return "Usaha tidak ditemukan";
    const sameActive = org.plan === req.requestedPlan;
    const expires = nextExpiry(sameActive ? org.planExpiresAt : null, req.period as "MONTHLY" | "YEARLY");
    await tx.update(organizations).set({ plan: req.requestedPlan, planExpiresAt: expires }).where(eq(organizations.id, org.id));
    await tx.update(planRequests).set({ status: "APPROVED", adminNote, decidedAt: new Date() }).where(and(eq(planRequests.id, id), eq(planRequests.status, "PENDING")));
    return null;
  });
  revalidatePath("/admin");
  revalidatePath("/dashboard", "layout");
  if (result) back({ error: result }, rt);
  back({ ok: "Pengajuan disetujui, paket diaktifkan" }, rt);
}

export async function rejectRequest(form: FormData) {
  await requireAdmin();
  const rt = String(form.get("returnTo") ?? "");
  const adminNote = String(form.get("adminNote") ?? "").trim().slice(0, 300) || null;
  const r = await db
    .update(planRequests)
    .set({ status: "REJECTED", adminNote, decidedAt: new Date() })
    .where(and(eq(planRequests.id, String(form.get("requestId"))), eq(planRequests.status, "PENDING")))
    .returning({ id: planRequests.id });
  revalidatePath("/admin");
  if (r.length === 0) back({ error: "Pengajuan tidak ditemukan atau sudah diproses" }, rt);
  back({ ok: "Pengajuan ditolak" }, rt);
}

const setPlanSchema = z.object({
  organizationId: z.string().min(1),
  plan: z.enum(PLAN_ORDER as [PlanId, ...PlanId[]]),
  months: z.coerce.number().int().min(0).max(36),
});

/** Ubah paket langsung (mis. hadiah, perpanjangan manual, atau turunkan ke Gratis). months=0 = tanpa perubahan masa berlaku. */
export async function setOrgPlan(form: FormData) {
  await requireAdmin();
  const rt = String(form.get("returnTo") ?? "");
  const p = setPlanSchema.safeParse(Object.fromEntries(form));
  if (!p.success) back({ error: "Input tidak valid" }, rt);
  const org = await db.query.organizations.findFirst({ where: eq(organizations.id, p.data.organizationId) });
  if (!org) back({ error: "Usaha tidak ditemukan" }, rt);
  let expires: string | null = org.planExpiresAt;
  if (p.data.plan === "FREE") expires = null;
  else if (p.data.months > 0) {
    const base = org.plan === p.data.plan && org.planExpiresAt && org.planExpiresAt > todayJakarta() ? org.planExpiresAt : todayJakarta();
    expires = format(addMonths(parseISO(base), p.data.months), "yyyy-MM-dd");
  } else if (org.plan === "FREE" || !expires) {
    back({ error: "Pilih durasi (bulan) untuk mengaktifkan paket berbayar" }, rt);
  }
  await db.update(organizations).set({ plan: p.data.plan, planExpiresAt: expires }).where(eq(organizations.id, org.id));
  revalidatePath("/admin");
  revalidatePath("/dashboard", "layout");
  back({ ok: `Paket ${org.name} diubah ke ${p.data.plan}` }, rt);
}

// ---------- Mode bantuan: admin menginput data atas nama klien ----------
// Memakai logika yang sama persis dengan dashboard klien (termasuk batas paket), dan SELALU dicatat di admin_audit.
async function onBehalf(
  form: FormData,
  action: string,
  run: (orgId: string, form: FormData) => Promise<ActionState>,
  describe: (form: FormData) => string,
): Promise<ActionState> {
  const admin = await requireAdmin();
  const orgId = String(form.get("organizationId") ?? "");
  const org = orgId ? await db.query.organizations.findFirst({ where: eq(organizations.id, orgId) }) : null;
  if (!org) return { error: "Klien tidak ditemukan" };
  const r = await run(orgId, form);
  if (r?.ok) {
    await db.insert(adminAudit).values({ adminEmail: admin.email, organizationId: orgId, action, detail: describe(form).slice(0, 300) });
  }
  revalidatePath(`/admin/clients/${orgId}`);
  return r;
}

const f = (form: FormData, k: string) => String(form.get(k) ?? "").trim();

export async function adminCreateProperty(_: ActionState, form: FormData): Promise<ActionState> {
  return onBehalf(form, "CREATE_PROPERTY", manage.createProperty, (x) => `Tambah properti "${f(x, "name")}"`);
}
export async function adminCreateUnits(_: ActionState, form: FormData): Promise<ActionState> {
  return onBehalf(form, "CREATE_UNITS", manage.createUnits, (x) => `Tambah kamar "${f(x, "names")}" (sewa ${f(x, "defaultRent")})`);
}
export async function adminCreateLease(_: ActionState, form: FormData): Promise<ActionState> {
  return onBehalf(form, "CREATE_LEASE", manage.createLease, (x) => `Tambah penghuni "${f(x, "name")}" (sewa ${f(x, "rentAmount")}, mulai ${f(x, "startDate")})`);
}
export async function adminCreateExpense(_: ActionState, form: FormData): Promise<ActionState> {
  return onBehalf(form, "CREATE_EXPENSE", manage.createExpense, (x) => `Catat pengeluaran ${f(x, "category")} ${f(x, "amount")} (${f(x, "date")})`);
}
