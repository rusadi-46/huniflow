// Test integrasi antrean WhatsApp ke PostgreSQL. Dilewati kecuali TEST_DATABASE_URL diisi.
// Jalankan: TEST_DATABASE_URL=postgres://user:pass@localhost:5432/huniflow_test npx vitest run
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
// Test mengosongkan tabel: nama database wajib memuat "test" agar database asli tidak terhapus.
if (url && !new URL(url).pathname.includes("test")) throw new Error("TEST_DATABASE_URL harus menunjuk database test");

describe.skipIf(!url)("antrean WhatsApp (database)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db/schema");
  let queue: typeof import("./wa-queue");
  let billing: typeof import("./invoices");

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("FONNTE_TOKEN", "");
    vi.stubEnv("XENDIT_SECRET_KEY", "");
    ({ db } = await import("@/db"));
    schema = await import("@/db/schema");
    queue = await import("./wa-queue");
    billing = await import("./invoices");
    await migrate(db, { migrationsFolder: "drizzle" });
  });

  beforeEach(async () => {
    await db.delete(schema.organizations);
  });

  let n = 0;
  async function setup(options: { extension?: boolean } = {}) {
    n++;
    const [org] = await db.insert(schema.organizations).values({ name: `Usaha ${n}` }).returning();
    const token = options.extension === false ? "" : await queue.issueToken(org.id);
    const [property] = await db.insert(schema.properties).values({ organizationId: org.id, name: "Kos" }).returning();
    const addInvoice = async (phone = "6281200000001") => {
      n++;
      const [unit] = await db.insert(schema.units).values({ propertyId: property.id, name: `K${n}`, defaultRent: 1000 }).returning();
      const [occupant] = await db.insert(schema.occupants).values({ organizationId: org.id, name: "Budi", phone }).returning();
      const [lease] = await db
        .insert(schema.leases)
        .values({ unitId: unit.id, occupantId: occupant.id, rentAmount: 1000, startDate: "2026-12-01", nextBillDate: "2027-01-01" })
        .returning();
      const [invoice] = await db
        .insert(schema.invoices)
        .values({ organizationId: org.id, leaseId: lease.id, number: `INV-${n}`, periodStart: "2026-12-01", periodEnd: "2026-12-31", dueDate: "2026-12-01", total: 1000, publicToken: `pub-${n}` })
        .returning();
      return { invoice, occupant };
    };
    return { orgId: org.id, token, addInvoice };
  }

  const logs = (orgId: string) => db.select().from(schema.messageLogs).where(eq(schema.messageLogs.organizationId, orgId));
  const occupant = async (id: string) => (await db.select().from(schema.occupants).where(eq(schema.occupants.id, id)))[0];
  const later = (seconds: number) => new Date(Date.now() + seconds * 1000);

  it("hanya token terbaru yang berlaku dan disimpan sebagai hash", async () => {
    const a = await setup();
    expect((await queue.findOrgByToken(a.token))?.id).toBe(a.orgId);
    expect((await queue.findOrgByToken(a.token))?.waTokenHash).not.toContain(a.token);
    const next = await queue.issueToken(a.orgId);
    expect(await queue.findOrgByToken(a.token)).toBeNull();
    expect((await queue.findOrgByToken(next))?.id).toBe(a.orgId);
    expect(await queue.findOrgByToken("")).toBeNull();
  });

  it("mode ekstensi mengantrekan sekali dan baru mencatat riwayat setelah dilaporkan", async () => {
    const a = await setup();
    const { invoice } = await a.addInvoice();
    expect(await billing.deliverInvoiceMessage(invoice.id, "INVOICE")).toEqual({ ok: true, queued: true });
    await billing.deliverInvoiceMessage(invoice.id, "INVOICE");
    expect(await queue.pendingCount(a.orgId)).toBe(1);
    expect(await logs(a.orgId)).toHaveLength(0);

    const claim = await queue.claimNext(a.orgId);
    expect(claim.job?.phone).toBe("6281200000001");
    await queue.reportResult(a.orgId, { id: claim.job!.id, attempt: claim.job!.attempt, status: "sent" });
    await queue.reportResult(a.orgId, { id: claim.job!.id, attempt: claim.job!.attempt, status: "failed" });
    expect((await logs(a.orgId)).map((l) => l.ok)).toEqual([true]);
  });

  it("tanpa mode ekstensi tetap memakai jalur lama", async () => {
    const a = await setup({ extension: false });
    const { invoice } = await a.addInvoice();
    expect(await billing.deliverInvoiceMessage(invoice.id, "INVOICE")).toEqual({ ok: true });
    expect(await queue.pendingCount(a.orgId)).toBe(0);
    expect(await logs(a.orgId)).toHaveLength(1);
  });

  it("usaha lain tidak bisa mengambil atau melaporkan pesan", async () => {
    const a = await setup();
    const b = await setup();
    await billing.deliverInvoiceMessage((await a.addInvoice()).invoice.id, "INVOICE");
    expect((await queue.claimNext(b.orgId)).job).toBeNull();
    const claim = await queue.claimNext(a.orgId);
    expect(await queue.reportResult(b.orgId, { id: claim.job!.id, attempt: claim.job!.attempt, status: "no_wa" })).toBeNull();
    expect(await logs(a.orgId)).toHaveLength(0);
  });

  it("no_wa menandai nomor, membatalkan antrean ke nomor itu, dan menolak kiriman berikutnya hanya di usaha itu", async () => {
    const a = await setup();
    const b = await setup();
    const first = await a.addInvoice();
    const second = await a.addInvoice();
    const other = await b.addInvoice();
    await billing.deliverInvoiceMessage(first.invoice.id, "INVOICE");
    await billing.deliverInvoiceMessage(second.invoice.id, "INVOICE");

    const claim = await queue.claimNext(a.orgId);
    await queue.reportResult(a.orgId, { id: claim.job!.id, attempt: claim.job!.attempt, status: "no_wa" });

    expect((await occupant(first.occupant.id)).waInvalidPhone).toBe("6281200000001");
    expect((await occupant(second.occupant.id)).waInvalidPhone).toBe("6281200000001");
    expect((await occupant(other.occupant.id)).waInvalidPhone).toBeNull();
    expect(await queue.pendingCount(a.orgId)).toBe(0);
    const result = await billing.deliverInvoiceMessage(first.invoice.id, "REMINDER");
    expect(result).toEqual({ ok: false, error: "Nomor tidak valid: tidak terdaftar di WhatsApp" });
    expect(await queue.pendingCount(a.orgId)).toBe(0);
  });

  it("kegagalan biasa tidak menandai nomor", async () => {
    const a = await setup();
    const first = await a.addInvoice();
    await billing.deliverInvoiceMessage(first.invoice.id, "INVOICE");
    const claim = await queue.claimNext(a.orgId);
    await queue.reportResult(a.orgId, { id: claim.job!.id, attempt: claim.job!.attempt, status: "failed", error: "x" });
    expect((await occupant(first.occupant.id)).waInvalidPhone).toBeNull();
  });

  it("menjaga jeda dan batas harian", async () => {
    const a = await setup();
    for (const phone of ["6281200000001", "6281200000002"]) await billing.deliverInvoiceMessage((await a.addInvoice(phone)).invoice.id, "INVOICE");
    await db.update(schema.organizations).set({ waDailyCap: 1 }).where(eq(schema.organizations.id, a.orgId));
    expect((await queue.claimNext(a.orgId)).job).not.toBeNull();
    expect((await queue.claimNext(a.orgId)).reason).toBe("cap");
    await db.update(schema.organizations).set({ waDailyCap: 5 }).where(eq(schema.organizations.id, a.orgId));
    expect((await queue.claimNext(a.orgId)).reason).toBe("gap");
    expect((await queue.claimNext(a.orgId, later(151))).job).not.toBeNull();
  });

  it("dua permintaan bersamaan hanya mendapat satu pesan", async () => {
    const a = await setup();
    for (const phone of ["6281200000001", "6281200000002"]) await billing.deliverInvoiceMessage((await a.addInvoice(phone)).invoice.id, "INVOICE");
    const results = await Promise.all([queue.claimNext(a.orgId), queue.claimNext(a.orgId)]);
    expect(results.filter((r) => r.job).length).toBe(1);
  });

  it("membatalkan tagihan yang sudah lunas dan menggagalkan pesan basi", async () => {
    const a = await setup();
    const paid = await a.addInvoice();
    await billing.deliverInvoiceMessage(paid.invoice.id, "INVOICE");
    await db.update(schema.invoices).set({ status: "PAID" }).where(eq(schema.invoices.id, paid.invoice.id));
    expect((await queue.claimNext(a.orgId)).reason).toBe("empty");

    await billing.deliverInvoiceMessage((await a.addInvoice()).invoice.id, "INVOICE");
    expect((await queue.claimNext(a.orgId, later(49 * 3600))).reason).toBe("empty");
    expect((await logs(a.orgId)).map((l) => l.ok)).toEqual([false]);
  });

  it("pesan tak dilaporkan menjadi belum terverifikasi, laporan terlambat diterima", async () => {
    const a = await setup();
    await billing.deliverInvoiceMessage((await a.addInvoice()).invoice.id, "INVOICE");
    const claim = await queue.claimNext(a.orgId);
    expect((await queue.claimNext(a.orgId, later(240))).job).toBeNull();
    await queue.reportResult(a.orgId, { id: claim.job!.id, attempt: claim.job!.attempt, status: "sent" });
    expect((await logs(a.orgId)).map((l) => l.ok).sort()).toEqual([false, true]);
  });

  it("kirim ulang menyegarkan pesan yang masih menunggu agar tidak dianggap basi", async () => {
    const a = await setup();
    const { invoice } = await a.addInvoice();
    await billing.deliverInvoiceMessage(invoice.id, "INVOICE");
    await db.update(schema.waQueue).set({ createdAt: new Date(Date.now() - 49 * 3_600_000) });

    await billing.deliverInvoiceMessage(invoice.id, "INVOICE");

    expect(await queue.pendingCount(a.orgId)).toBe(1);
    expect((await queue.claimNext(a.orgId)).job).not.toBeNull();
  });

  it("mematikan mode tidak meninggalkan pesan yang menggantung", async () => {
    const a = await setup();
    await billing.deliverInvoiceMessage((await a.addInvoice()).invoice.id, "INVOICE");
    await queue.claimNext(a.orgId);

    await queue.disableExtension(a.orgId);

    expect(await queue.pendingCount(a.orgId)).toBe(0);
    expect((await logs(a.orgId)).map((l) => l.ok)).toEqual([false]);
  });

  it("mematikan mode mencabut token dan membatalkan antrean", async () => {
    const a = await setup();
    await billing.deliverInvoiceMessage((await a.addInvoice()).invoice.id, "INVOICE");
    expect(await queue.disableExtension(a.orgId)).toBe(1);
    expect(await queue.findOrgByToken(a.token)).toBeNull();
  });
});
