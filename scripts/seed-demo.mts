// Data dummy untuk menguji setiap halaman (HANYA untuk lokal/staging — menolak jalan di production).
//
//   npm run seed:demo          -> buat ulang data demo (idempoten: akun demo lama dihapus dulu)
//   npm run seed:demo -- --clean  -> hapus data demo saja
//
// Akun (semua password: Demo12345!):
//   pro@demo.huniflow.test      OWNER paket Pro, data paling lengkap
//   gratis@demo.huniflow.test   OWNER paket Gratis, kuota penuh + 1 pengajuan upgrade menunggu
//   mulai@demo.huniflow.test    OWNER paket Mulai, hampir kedaluwarsa (H-5)
//   kadaluarsa@demo.huniflow.test OWNER paket Mulai yang sudah lewat masa berlaku (turun ke Gratis)
// Admin: pakai akun dari `npm run admin:create`.
import nextEnv from "@next/env";
import { randomBytes } from "node:crypto";

nextEnv.loadEnvConfig(process.cwd());
if (process.env.NODE_ENV === "production") {
  console.error("Seed demo ditolak di production.");
  process.exit(1);
}

const { default: bcrypt } = await import("bcryptjs");
const { inArray } = await import("drizzle-orm");
const { db } = await import("../src/db/index");
const S = await import("../src/db/schema");
const B = await import("../src/lib/billing");

const PASSWORD = "Demo12345!";
const EMAILS = ["pro", "gratis", "mulai", "kadaluarsa"].map((x) => `${x}@demo.huniflow.test`);

// Hapus data demo lama (cascade ke semua tabel anak).
const old = await db.select({ orgId: S.users.organizationId }).from(S.users).where(inArray(S.users.email, EMAILS));
if (old.length) await db.delete(S.organizations).where(inArray(S.organizations.id, [...new Set(old.map((o) => o.orgId))]));
if (process.argv.includes("--clean")) {
  console.log("Data demo dihapus.");
  process.exit(0);
}

const hash = await bcrypt.hash(PASSWORD, 10);
const today = B.todayJakarta();
const d = (n: number) => B.addDaysStr(today, n);
const at = (n: number, hour = 10) => new Date(`${d(n)}T${String(hour).padStart(2, "0")}:00:00+07:00`);
const token = () => randomBytes(18).toString("base64url");
let seq = 0;
const number = (start: string) => B.invoiceNumber(start, String(++seq).padStart(6, "0").toUpperCase());

async function org(name: string, plan: string, planExpiresAt: string | null, ownerEmail: string, ownerName: string, extra: Partial<typeof S.organizations.$inferInsert> = {}) {
  const [o] = await db.insert(S.organizations).values({ name, plan, planExpiresAt, ...extra }).returning();
  const [u] = await db.insert(S.users).values({ organizationId: o.id, name: ownerName, email: ownerEmail, phone: "6281200000001", passwordHash: hash, role: "OWNER" }).returning();
  return { o, u };
}

async function property(orgId: string, name: string, type: "KOS" | "KONTRAKAN" | "PERUMAHAN", address: string, unitNames: string[], rent: number) {
  const [p] = await db.insert(S.properties).values({ organizationId: orgId, name, type, address }).returning();
  const us = await db.insert(S.units).values(unitNames.map((n) => ({ propertyId: p.id, name: n, defaultRent: rent }))).returning();
  return { p, us };
}

type InvState = "PAID" | "UNPAID" | "CANCELLED";
async function tenant(orgId: string, unitId: string, name: string, phone: string, rent: number, cycle: "DAILY" | "MONTHLY" | "YEARLY", startOffset: number, invoicesSpec: { startOffset: number; state: InvState; method?: "CASH" | "TRANSFER" | "GATEWAY"; msgOk?: boolean | null }[], opts: { charge?: [string, number]; ended?: boolean } = {}) {
  const [occ] = await db.insert(S.occupants).values({ organizationId: orgId, name, phone, idNumber: "3201" + String(Math.floor(Math.random() * 1e12)).padStart(12, "0") }).returning();
  const start = d(startOffset);
  const [lease] = await db.insert(S.leases).values({
    unitId, occupantId: occ.id, rentAmount: rent, cycle, startDate: start, deposit: rent,
    nextBillDate: B.addDaysStr(start, 30 * (invoicesSpec.length || 1)), status: opts.ended ? "ENDED" : "ACTIVE", endDate: opts.ended ? d(-3) : null,
  }).returning();
  if (opts.charge) await db.insert(S.leaseCharges).values({ leaseId: lease.id, label: opts.charge[0], amount: opts.charge[1] });
  for (const spec of invoicesSpec) {
    const ps = d(spec.startOffset);
    const pe = B.periodEnd(start, ps, cycle);
    const total = rent + (opts.charge?.[1] ?? 0);
    const [inv] = await db.insert(S.invoices).values({
      organizationId: orgId, leaseId: lease.id, number: number(ps), periodStart: ps, periodEnd: pe, dueDate: ps, total,
      status: spec.state, publicToken: token(), paidAt: spec.state === "PAID" ? at(spec.startOffset + 2) : null,
    }).returning();
    await db.insert(S.invoiceItems).values([{ invoiceId: inv.id, label: `Sewa ${B.formatTanggal(ps)}`, amount: rent }, ...(opts.charge ? [{ invoiceId: inv.id, label: opts.charge[0], amount: opts.charge[1] }] : [])]);
    if (spec.state === "PAID") await db.insert(S.payments).values({ invoiceId: inv.id, amount: total, method: spec.method ?? "TRANSFER", paidAt: at(spec.startOffset + 2), note: spec.method === "GATEWAY" ? "QRIS" : null, gatewayRef: spec.method === "GATEWAY" ? `DEMO-${inv.id}` : null });
    if (spec.msgOk !== null && spec.msgOk !== undefined) {
      const body = `Tagihan sewa *${name}* ${B.formatRupiah(total)} — bayar: /pay/${inv.publicToken}`;
      await db.insert(S.messageLogs).values({ organizationId: orgId, invoiceId: inv.id, kind: "INVOICE", to: phone, body, ok: spec.msgOk, error: spec.msgOk ? null : "Nomor tidak terdaftar di WhatsApp", createdAt: at(spec.startOffset - 3, 8) });
      if (spec.state === "UNPAID" && spec.startOffset < -5) await db.insert(S.messageLogs).values({ organizationId: orgId, invoiceId: inv.id, kind: "REMINDER", to: phone, body: `Pengingat: tagihan ${B.formatRupiah(total)} sudah lewat jatuh tempo.`, ok: true, createdAt: at(spec.startOffset + 3, 8) });
      if (spec.state === "PAID") await db.insert(S.messageLogs).values({ organizationId: orgId, invoiceId: inv.id, kind: "RECEIPT", to: phone, body: `Terima kasih ${name}, pembayaran ${B.formatRupiah(total)} diterima.`, ok: true, createdAt: at(spec.startOffset + 2, 11) });
    }
  }
}

// ---- 1) PRO: data lengkap ----
{
  const { o, u } = await org("Kos Melati Indah (DEMO)", "PRO", d(200), EMAILS[0], "Bu Rina Demo");
  const A = await property(o.id, "Kos Melati Putri", "KOS", "Jl. Melati No. 12, Bandung", ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8"], 1_200_000);
  const K = await property(o.id, "Kontrakan Mawar", "KONTRAKAN", "Jl. Mawar Raya 5, Bandung", ["Rumah 1", "Rumah 2", "Rumah 3"], 2_500_000);
  const P = await property(o.id, "Griya Kenanga", "PERUMAHAN", "Cluster Kenanga Blok C, Cimahi", ["C-01", "C-02"], 3_200_000);
  const names = ["Andi Pratama", "Siti Nurhaliza", "Budi Santoso", "Dewi Lestari", "Rizky Ramadhan", "Maya Anggraini", "Fajar Nugroho", "Putri Wulandari"];
  const spec: { s: InvState; m?: "CASH" | "TRANSFER" | "GATEWAY" }[][] = [
    [{ s: "PAID", m: "GATEWAY" }, { s: "PAID", m: "GATEWAY" }, { s: "PAID", m: "TRANSFER" }],
    [{ s: "PAID", m: "CASH" }, { s: "PAID", m: "TRANSFER" }, { s: "UNPAID" }],
    [{ s: "PAID", m: "TRANSFER" }, { s: "UNPAID" }, { s: "UNPAID" }], // menunggak 2 bulan
    [{ s: "PAID", m: "GATEWAY" }, { s: "PAID", m: "GATEWAY" }, { s: "UNPAID" }],
    [{ s: "PAID", m: "TRANSFER" }, { s: "PAID", m: "CASH" }, { s: "CANCELLED" }],
    [{ s: "PAID", m: "GATEWAY" }, { s: "PAID", m: "GATEWAY" }, { s: "PAID", m: "GATEWAY" }],
    [{ s: "PAID", m: "TRANSFER" }, { s: "PAID", m: "TRANSFER" }, { s: "UNPAID" }],
    [{ s: "PAID", m: "CASH" }, { s: "PAID", m: "CASH" }, { s: "PAID", m: "CASH" }],
  ];
  for (let i = 0; i < names.length; i++) {
    const offs = [-62, -32, -2]; // periode: 2 bln lalu, bln lalu, bln ini (jatuh tempo kemarin/lusa)
    await tenant(o.id, A.us[i].id, names[i], `62812345600${String(i).padStart(2, "0")}`, 1_200_000, "MONTHLY", -92,
      spec[i].map((x, k) => ({ startOffset: offs[k] + (i % 3) * 3, state: x.s, method: x.m, msgOk: i === 2 && k === 2 ? false : i === 6 && k === 2 ? false : true })),
      { charge: i % 2 === 0 ? ["Listrik", 150_000] : undefined });
  }
  await tenant(o.id, K.us[0].id, "Keluarga Hendra", "6281399900011", 2_500_000, "MONTHLY", -120, [{ startOffset: -32, state: "PAID", method: "TRANSFER", msgOk: true }, { startOffset: -2, state: "UNPAID", msgOk: true }], { charge: ["Air & kebersihan", 100_000] });
  await tenant(o.id, K.us[1].id, "Ibu Ratna (tahunan)", "6281399900012", 24_000_000, "YEARLY", -200, [{ startOffset: -200, state: "PAID", method: "TRANSFER", msgOk: true }]);
  await tenant(o.id, P.us[0].id, "Yoga (harian, magang)", "6281399900013", 150_000, "DAILY", -10, [{ startOffset: -1, state: "UNPAID", msgOk: true }, { startOffset: 0, state: "UNPAID", msgOk: null }]);
  await tenant(o.id, P.us[1].id, "Mantan Penghuni Lia", "6281399900014", 3_200_000, "MONTHLY", -150, [{ startOffset: -62, state: "PAID", method: "CASH", msgOk: true }], { ended: true });
  // Penyewa dengan riwayat panjang (36 tagihan lunas) supaya pagination terlihat saat pengujian.
  await tenant(o.id, K.us[2].id, "Pak Hartono (riwayat panjang)", "6281388800001", 2_000_000, "MONTHLY", -1100,
    Array.from({ length: 36 }, (_, i) => ({ startOffset: -1080 + i * 30, state: "PAID" as const, method: "TRANSFER" as const, msgOk: i % 9 === 0 ? false : true })));
  // (semua kamar terisi kecuali C-02 milik penghuni yang sudah keluar)

  const cats = ["Listrik", "Air", "Internet", "Perbaikan", "Kebersihan", "Gaji penjaga", "Pajak/PBB", "Lainnya"];
  const rows: (typeof S.expenses.$inferInsert)[] = [];
  for (let m = 0; m < 4; m++) for (let k = 0; k < 6; k++) {
    rows.push({ organizationId: o.id, propertyId: [A.p.id, K.p.id, P.p.id, null][(m + k) % 4], category: cats[(m * 3 + k) % cats.length], amount: 75_000 + ((m * 7 + k * 13) % 20) * 50_000, date: d(-m * 30 - k * 4 - 1), note: k % 2 ? "Bukti sudah difoto" : null });
  }
  await db.insert(S.expenses).values(rows);
  await db.insert(S.planRequests).values([
    { organizationId: o.id, requestedPlan: "STARTER", period: "MONTHLY", amount: 49_000, status: "APPROVED", adminNote: "Terima kasih, sudah aktif", decidedAt: at(-90), createdAt: at(-91) },
    { organizationId: o.id, requestedPlan: "PRO", period: "YEARLY", amount: 990_000, status: "APPROVED", adminNote: "Lunas via transfer BCA", decidedAt: at(-30), createdAt: at(-31) },
  ]);
  void u;
}

// ---- 2) GRATIS: kuota penuh + pengajuan menunggu ----
{
  const { o } = await org("Kos Sederhana (DEMO Gratis)", "FREE", null, EMAILS[1], "Pak Slamet Demo");
  const A = await property(o.id, "Kos Sederhana", "KOS", "Gg. Kenari 3, Yogyakarta", ["1", "2", "3", "4", "5"], 700_000);
  for (let i = 0; i < 5; i++) await tenant(o.id, A.us[i].id, ["Agus", "Bayu", "Citra", "Dimas", "Eka"][i], `62877000000${i}`, 700_000, "MONTHLY", -40, [{ startOffset: -10, state: i < 3 ? "PAID" : "UNPAID", method: "CASH", msgOk: i === 4 ? false : true }]);
  await db.insert(S.expenses).values([{ organizationId: o.id, category: "Listrik", amount: 320_000, date: d(-5) }, { organizationId: o.id, category: "Air", amount: 90_000, date: d(-8) }]);
  await db.insert(S.planRequests).values({ organizationId: o.id, requestedPlan: "STARTER", period: "YEARLY", amount: 490_000, note: "Mau tambah kamar, bayar transfer ya", status: "PENDING" });
}

// ---- 3) MULAI hampir kedaluwarsa ----
{
  const { o } = await org("Kontrakan Harapan (DEMO Mulai)", "STARTER", d(5), EMAILS[2], "Bu Tini Demo", { sendHour: 9, invoiceLeadDays: 5, reminderOffsets: [1, 5, 10] });
  const A = await property(o.id, "Kontrakan Harapan", "KONTRAKAN", "Jl. Harapan 9, Surabaya", ["Unit 1", "Unit 2", "Unit 3", "Unit 4"], 1_800_000);
  for (let i = 0; i < 3; i++) await tenant(o.id, A.us[i].id, ["Lukman", "Mira", "Nanda"][i], `62856000000${i}`, 1_800_000, "MONTHLY", -70, [{ startOffset: -40, state: "PAID", method: "TRANSFER", msgOk: true }, { startOffset: -10, state: i === 0 ? "PAID" : "UNPAID", method: "GATEWAY", msgOk: true }]);
  await db.insert(S.planRequests).values({ organizationId: o.id, requestedPlan: "STARTER", period: "MONTHLY", amount: 49_000, status: "REJECTED", adminNote: "Bukti transfer tidak terbaca, silakan ajukan ulang", decidedAt: at(-20), createdAt: at(-21) });
}

// ---- 4) KADALUARSA ----
{
  const { o } = await org("Kos Lama (DEMO Kadaluarsa)", "STARTER", d(-12), EMAILS[3], "Pak Oscar Demo");
  const A = await property(o.id, "Kos Lama A", "KOS", "Jl. Lama 1, Medan", ["1", "2", "3"], 900_000);
  await property(o.id, "Kos Lama B", "KOS", "Jl. Lama 2, Medan", ["1", "2"], 900_000);
  await tenant(o.id, A.us[0].id, "Putra", "6281100000001", 900_000, "MONTHLY", -50, [{ startOffset: -20, state: "UNPAID", msgOk: true }]);
}

console.log("Data demo dibuat. Password semua akun:", PASSWORD);
for (const e of EMAILS) console.log(" -", e);
process.exit(0);
