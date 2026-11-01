import { describe, expect, it } from "vitest";
import { clampFromToRetention, effectiveSchedule, getPlan, isPlanExpired, nextExpiry, orgPlan, PLANS } from "./plans";

describe("plans", () => {
  it("paket tak dikenal jatuh ke FREE", () => {
    expect(getPlan("???").id).toBe("FREE");
    expect(getPlan(undefined).id).toBe("FREE");
  });
  it("paket makin tinggi tidak lebih sempit", () => {
    expect(PLANS.STARTER.maxUnits).toBeGreaterThan(PLANS.FREE.maxUnits);
    expect(PLANS.PRO.maxUnits).toBeGreaterThan(PLANS.STARTER.maxUnits);
    expect(PLANS.PRO.priceMonthly).toBeGreaterThan(PLANS.STARTER.priceMonthly);
  });
  it("gratis memakai jadwal standar walau kolom diubah", () => {
    const s = effectiveSchedule({ plan: "FREE", invoiceLeadDays: 7, reminderOffsets: [1], sendHour: 20 });
    expect(s).toEqual({ invoiceLeadDays: 3, reminderOffsets: [0, 3, 7, 14], sendHour: 8 });
  });
  it("berbayar memakai jadwal kustom", () => {
    const s = effectiveSchedule({ plan: "STARTER", invoiceLeadDays: 7, reminderOffsets: [1], sendHour: 20 });
    expect(s).toEqual({ invoiceLeadDays: 7, reminderOffsets: [1], sendHour: 20 });
  });
  it("clampFromToRetention memotong rentang lama", () => {
    expect(clampFromToRetention("2020-01-01", "2026-11-01", 30)).toEqual({ from: "2026-10-03", clamped: true });
    expect(clampFromToRetention("2026-10-20", "2026-11-01", 30)).toEqual({ from: "2026-10-20", clamped: false });
  });
  it("paket berbayar kedaluwarsa dianggap Gratis", () => {
    expect(isPlanExpired({ plan: "STARTER", planExpiresAt: "2026-10-31" }, "2026-11-01")).toBe(true);
    expect(isPlanExpired({ plan: "STARTER", planExpiresAt: "2026-11-01" }, "2026-11-01")).toBe(false);
    expect(isPlanExpired({ plan: "FREE", planExpiresAt: null }, "2026-11-01")).toBe(false);
    expect(orgPlan({ plan: "PRO", planExpiresAt: "2020-01-01" }).id).toBe("FREE");
    expect(orgPlan({ plan: "PRO", planExpiresAt: "2999-01-01" }).id).toBe("PRO");
  });
  it("nextExpiry memperpanjang dari masa berlaku yang masih aktif", () => {
    expect(nextExpiry(null, "MONTHLY", "2026-11-01")).toBe("2026-12-01");
    expect(nextExpiry("2026-11-20", "MONTHLY", "2026-11-01")).toBe("2026-12-20");
    expect(nextExpiry("2026-10-01", "YEARLY", "2026-11-01")).toBe("2027-11-01"); // sudah lewat -> dari hari ini
    expect(nextExpiry(null, "MONTHLY", "2026-01-31")).toBe("2026-02-28");
  });
});
