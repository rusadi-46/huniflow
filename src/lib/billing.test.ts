import { describe, expect, it } from "vitest";
import { isReminderDue, nextPeriodStart, normalizePhone, planInvoices, todayJakarta, type LeaseForBilling } from "./billing";

describe("nextPeriodStart", () => {
  it("bulanan dari tanggal 31 tidak bergeser", () => {
    const a = "2026-01-31";
    expect(nextPeriodStart(a, "2026-01-31", "MONTHLY")).toBe("2026-02-28");
    expect(nextPeriodStart(a, "2026-02-28", "MONTHLY")).toBe("2026-03-31");
    expect(nextPeriodStart(a, "2026-03-31", "MONTHLY")).toBe("2026-04-30");
  });
  it("tahunan dan harian", () => {
    expect(nextPeriodStart("2028-02-29", "2028-02-29", "YEARLY")).toBe("2029-02-28");
    expect(nextPeriodStart("2026-11-01", "2026-11-30", "DAILY")).toBe("2026-12-01");
  });
});

const lease = (over: Partial<LeaseForBilling> = {}): LeaseForBilling => ({
  startDate: "2026-11-05",
  endDate: null,
  nextBillDate: "2026-11-05",
  cycle: "MONTHLY",
  rentAmount: 800_000,
  extraCharges: [{ label: "Wifi", amount: 50_000 }],
  ...over,
});

describe("planInvoices", () => {
  it("membuat tagihan H-3 sebelum periode", () => {
    expect(planInvoices(lease(), "2026-11-01").invoices).toHaveLength(0);
    const r = planInvoices(lease(), "2026-11-02");
    expect(r.invoices).toHaveLength(1);
    expect(r.invoices[0]).toMatchObject({ periodStart: "2026-11-05", periodEnd: "2026-12-04", total: 850_000 });
    expect(r.nextBillDate).toBe("2026-12-05");
  });
  it("mengejar periode yang terlewat", () => {
    const r = planInvoices(lease({ startDate: "2026-08-05", nextBillDate: "2026-08-05" }), "2026-11-01");
    expect(r.invoices.map((i) => i.periodStart)).toEqual(["2026-08-05", "2026-09-05", "2026-10-05"]);
  });
  it("berhenti di tanggal akhir sewa", () => {
    const r = planInvoices(lease({ endDate: "2026-11-20" }), "2026-12-10");
    expect(r.invoices).toHaveLength(1);
    expect(r.invoices[0].periodEnd).toBe("2026-11-20");
  });
});

describe("planInvoices dengan biaya tambahan dari database", () => {
  it("item tagihan hanya berisi label dan jumlah (tanpa id biaya sewa)", () => {
    const charge = { id: "charge-1", leaseId: "lease-1", label: "Listrik", amount: 150_000 };
    const r = planInvoices(lease({ startDate: "2026-08-01", nextBillDate: "2026-08-01", extraCharges: [charge] as unknown as LeaseForBilling["extraCharges"] }), "2026-10-30");
    expect(r.invoices.length).toBeGreaterThan(1);
    for (const inv of r.invoices) for (const item of inv.items) expect(Object.keys(item).sort()).toEqual(["amount", "label"]);
  });
});

describe("isReminderDue", () => {
  it("mengikuti jadwal H, H+3, H+7", () => {
    expect(isReminderDue("2026-11-05", "2026-11-04", null)).toBe(false);
    expect(isReminderDue("2026-11-05", "2026-11-05", null)).toBe(true);
    expect(isReminderDue("2026-11-05", "2026-11-06", "2026-11-05")).toBe(false);
    expect(isReminderDue("2026-11-05", "2026-11-08", "2026-11-05")).toBe(true);
    expect(isReminderDue("2026-11-05", "2026-11-10", "2026-11-08")).toBe(false);
  });
  it("tetap mengingatkan jika cron sempat mati", () => {
    expect(isReminderDue("2026-11-05", "2026-11-13", "2026-11-05")).toBe(true);
  });
});

describe("util", () => {
  it("normalisasi nomor HP", () => {
    expect(normalizePhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizePhone("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizePhone("12345")).toBeNull();
  });
  it("tanggal Jakarta", () => {
    expect(todayJakarta(new Date("2026-10-31T20:00:00Z"))).toBe("2026-11-01");
  });
});

describe("isReminderDue dengan offset kustom", () => {
  it("hanya mengikuti hari yang dipilih", () => {
    const o = [0, 5];
    expect(isReminderDue("2026-11-05", "2026-11-05", null, o)).toBe(true);
    expect(isReminderDue("2026-11-05", "2026-11-08", "2026-11-05", o)).toBe(false); // belum H+5
    expect(isReminderDue("2026-11-05", "2026-11-10", "2026-11-05", o)).toBe(true); // H+5
    expect(isReminderDue("2026-11-05", "2026-11-12", "2026-11-10", o)).toBe(false);
  });
  it("urutan offset tidak berpengaruh", () => {
    expect(isReminderDue("2026-11-05", "2026-11-10", "2026-11-05", [5, 0])).toBe(true);
  });
});
