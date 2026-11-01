import { createHash, timingSafeEqual } from "node:crypto";

/** Bandingkan dua string rahasia tanpa bocor lewat waktu eksekusi. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
