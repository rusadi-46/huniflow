import { describe, expect, it } from "vitest";
import { fullMonthOf, inclusiveDays, isDateStr, monthRange, resolveRange, shiftMonth } from "./period";

describe("period", () => {
  it("monthRange menangani Februari kabisat", () => {
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });
  it("shiftMonth melewati batas tahun", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
  it("isDateStr menolak tanggal palsu", () => {
    expect(isDateStr("2026-02-30")).toBe(false);
    expect(isDateStr("abc")).toBe(false);
    expect(isDateStr("2026-02-28")).toBe(true);
  });
  it("resolveRange: default bulan ini, tukar terbalik, batasi 2 tahun", () => {
    expect(resolveRange({}, "2026-11-01")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolveRange({ from: "2026-05-10", to: "2026-05-01" }, "2026-11-01")).toEqual({ from: "2026-05-01", to: "2026-05-10" });
    const r = resolveRange({ from: "2000-01-01", to: "2026-01-01" }, "2026-11-01");
    expect(inclusiveDays(r.from, r.to)).toBe(731);
  });
  it("fullMonthOf", () => {
    expect(fullMonthOf("2026-11-01", "2026-11-30")).toBe("2026-11");
    expect(fullMonthOf("2026-11-01", "2026-11-29")).toBeNull();
  });
});
