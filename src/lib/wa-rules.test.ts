import { describe, expect, it } from "vitest";
import { GAP_MAX_SEC, GAP_MIN_SEC, gapSeconds, isInvalidNumber, pausedUntil, secondsUntilNext } from "./wa-rules";

const now = new Date("2026-12-01T10:00:00Z");
const rows = (...status: string[]) => status.map((s, i) => ({ status: s, claimedAt: new Date(now.getTime() - i * 60_000) }));

describe("aturan antrean WhatsApp", () => {
  it("jeda selalu di dalam batas dan tetap untuk id yang sama", () => {
    for (let i = 0; i < 200; i++) {
      const id = crypto.randomUUID();
      expect(gapSeconds(id)).toBeGreaterThanOrEqual(GAP_MIN_SEC);
      expect(gapSeconds(id)).toBeLessThanOrEqual(GAP_MAX_SEC);
      expect(gapSeconds(id)).toBe(gapSeconds(id));
    }
  });
  it("tidak menunggu bila belum pernah mengirim atau jeda sudah lewat", () => {
    expect(secondsUntilNext(undefined, now)).toBe(0);
    expect(secondsUntilNext({ id: "a", claimedAt: new Date(now.getTime() - 3_600_000) }, now)).toBe(0);
    expect(secondsUntilNext({ id: "a", claimedAt: now }, now)).toBe(gapSeconds("a"));
  });
  it("berhenti 30 menit setelah 3 kegagalan beruntun", () => {
    expect(pausedUntil(rows("FAILED", "UNVERIFIED", "FAILED"), now)).toEqual(new Date(now.getTime() + 30 * 60_000));
    expect(pausedUntil(rows("FAILED", "SENT", "FAILED"), now)).toBeNull();
    expect(pausedUntil(rows("FAILED", "FAILED"), now)).toBeNull();
    expect(pausedUntil(rows("FAILED", "FAILED", "FAILED"), new Date(now.getTime() + 31 * 60_000))).toBeNull();
  });
  it("berhenti bila 5 percobaan terakhir tidak ada yang terkirim", () => {
    expect(pausedUntil(rows("NO_WA", "NO_WA", "NO_WA", "NO_WA"), now)).toBeNull();
    expect(pausedUntil(rows("NO_WA", "NO_WA", "FAILED", "NO_WA", "NO_WA"), now)).not.toBeNull();
  });
  it("nomor tidak valid hanya berlaku untuk nomor yang sama", () => {
    expect(isInvalidNumber({ phone: "6281", waInvalidPhone: "6281" })).toBe(true);
    expect(isInvalidNumber({ phone: "6282", waInvalidPhone: "6281" })).toBe(false);
    expect(isInvalidNumber({ phone: "6281", waInvalidPhone: null })).toBe(false);
  });
});
