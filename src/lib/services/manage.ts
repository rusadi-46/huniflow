// Logika tambah data (properti, kamar, penghuni, pengeluaran) untuk SATU usaha.
// Dipakai bersama oleh dashboard klien (organizationId dari sesi) dan panel admin
// saat membantu klien menginput data (organizationId dari admin yang sudah terverifikasi).
import "server-only";
import { and, count, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { expenses, leaseCharges, leases, occupants, organizations, properties, units } from "@/db/schema";
import { normalizePhone, todayJakarta } from "@/lib/billing";
import { orgPlan } from "@/lib/plans";
import { generateDueInvoices } from "@/lib/services/invoices";

export type ActionState = { error?: string; ok?: string } | undefined;

const rupiah = z.coerce.number().int().min(0).max(1_000_000_000);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid");

export async function ownedProperty(orgId: string, propertyId: string) {
  return db.query.properties.findFirst({ where: and(eq(properties.id, propertyId), eq(properties.organizationId, orgId)) });
}

export async function ownedUnit(orgId: string, unitId: string) {
  const u = await db.query.units.findFirst({ where: eq(units.id, unitId), with: { property: true, leases: true } });
  return u && u.property.organizationId === orgId ? u : null;
}

function expandUnitNames(input: string): string[] {
  const range = input.match(/^(\D*)(\d+)\s*-\s*(\d+)$/);
  if (range) {
    const [, prefix, a, b] = range;
    const [from, to] = [Number(a), Number(b)];
    if (to < from || to - from > 199) return [];
    const label = prefix.trim() ? prefix : "Kamar ";
    return Array.from({ length: to - from + 1 }, (_, i) => `${label}${from + i}`.trim());
  }
  return [...new Set(input.split(",").map((x) => x.trim()).filter(Boolean))];
}

const leaseSchema = z.object({
  unitId: z.string().min(1, "Pilih kamar"),
  name: z.string().trim().min(1, "Nama penghuni wajib diisi"),
  phone: z.string().trim().min(1, "No. WhatsApp wajib diisi"),
  idNumber: z.string().trim().optional(),
  rentAmount: rupiah.refine((n) => n > 0, "Harga sewa wajib diisi"),
  cycle: z.enum(["DAILY", "MONTHLY", "YEARLY"]),
  startDate: dateStr,
  deposit: rupiah.default(0),
  chargeLabel: z.string().trim().optional(),
  chargeAmount: rupiah.optional(),
});

export async function createProperty(orgId: string, form: FormData): Promise<ActionState> {
  const p = z
    .object({ name: z.string().trim().min(1, "Nama properti wajib diisi"), type: z.enum(["KOS", "KONTRAKAN", "PERUMAHAN"]), address: z.string().trim().optional() })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const org = await db.query.organizations.findFirst({ where: eq(organizations.id, orgId) });
  const plan = orgPlan(org);
  // Kunci per-usaha selama cek batas + insert, agar klik ganda tidak melewati batas paket.
  const full = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"limits:" + orgId}))`);
    const [{ n }] = await tx.select({ n: count() }).from(properties).where(eq(properties.organizationId, orgId));
    if (n >= plan.maxProperties) return true;
    await tx.insert(properties).values({ ...p.data, organizationId: orgId });
    return false;
  });
  if (full) return { error: `Paket ${plan.name} maksimal ${plan.maxProperties} properti. Upgrade paket di menu Paket untuk menambah.` };
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin", "layout");
  return { ok: "Properti dibuat. Langkah berikutnya: tambahkan kamarnya." };
}

export async function createUnits(orgId: string, form: FormData): Promise<ActionState> {
  const p = z
    .object({
      propertyId: z.string(),
      names: z.string().trim().min(1, "Isi nama kamar"),
      defaultRent: rupiah,
    })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  if (!(await ownedProperty(orgId, p.data.propertyId))) return { error: "Properti tidak ditemukan" };

  // Boleh banyak sekaligus: "1A, 1B, 1C" atau "1-10"
  const names = expandUnitNames(p.data.names);
  if (names.length === 0 || names.length > 200) return { error: "Format nama kamar tidak valid" };

  const org = await db.query.organizations.findFirst({ where: eq(organizations.id, orgId) });
  const plan = orgPlan(org);
  const used = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"limits:" + orgId}))`);
    const [{ n }] = await tx
      .select({ n: count() })
      .from(units)
      .innerJoin(properties, eq(units.propertyId, properties.id))
      .where(eq(properties.organizationId, orgId));
    if (n + names.length > plan.maxUnits) return { n, full: true };
    await tx
      .insert(units)
      .values(names.map((name) => ({ name, propertyId: p.data.propertyId, defaultRent: p.data.defaultRent })))
      .onConflictDoNothing();
    return { n, full: false };
  });
  if (used.full) {
    return { error: `Paket ${plan.name} maksimal ${plan.maxUnits} kamar (terpakai ${used.n}). Upgrade paket di menu Paket untuk menambah.` };
  }
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin", "layout");
  return { ok: `${names.length} kamar ditambahkan. Berikutnya: tambahkan penghuni di menu Penghuni.` };
}

export async function createLease(orgId: string, form: FormData): Promise<ActionState> {
  const p = leaseSchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const d = p.data;
  const phone = normalizePhone(d.phone);
  if (!phone) return { error: "Nomor WhatsApp tidak valid" };

  const unit = await ownedUnit(orgId, d.unitId);
  if (!unit) return { error: "Kamar tidak ditemukan" };
  if (unit.leases.some((l) => l.status === "ACTIVE")) return { error: "Kamar sudah terisi" };

  await db.transaction(async (tx) => {
    const [occ] = await tx
      .insert(occupants)
      .values({ organizationId: orgId, name: d.name, phone, idNumber: d.idNumber || null })
      .returning();
    const [lease] = await tx
      .insert(leases)
      .values({
        unitId: unit.id,
        occupantId: occ.id,
        rentAmount: d.rentAmount,
        cycle: d.cycle,
        startDate: d.startDate,
        nextBillDate: d.startDate,
        deposit: d.deposit,
      })
      .returning();
    if (d.chargeLabel && d.chargeAmount) {
      await tx.insert(leaseCharges).values({ leaseId: lease.id, label: d.chargeLabel, amount: d.chargeAmount });
    }
  });

  // Jika periode pertama sudah dekat (<= H-3), tagihan langsung dibuat & dikirim.
  await generateDueInvoices(todayJakarta(), orgId);
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin", "layout");
  return { ok: `${d.name} ditambahkan ke ${unit.name}` };
}

export async function createExpense(orgId: string, form: FormData): Promise<ActionState> {
  const p = z
    .object({
      category: z.string().trim().min(1),
      amount: rupiah.refine((n) => n > 0, "Jumlah wajib diisi"),
      date: dateStr,
      propertyId: z.string().optional(),
      note: z.string().trim().optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const propertyId = p.data.propertyId && (await ownedProperty(orgId, p.data.propertyId)) ? p.data.propertyId : null;
  await db.insert(expenses).values({ ...p.data, propertyId, organizationId: orgId });
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin", "layout");
  return { ok: "Pengeluaran dicatat" };
}

