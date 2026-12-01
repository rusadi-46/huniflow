// Aturan antrean WhatsApp lewat ekstensi browser. Murni (tanpa database) agar mudah diuji.

/** Pesan yang diambil tapi tidak dilaporkan dalam rentang ini tidak diulang otomatis (agar tidak terkirim ganda). */
export const CLAIM_TTL_MS = 3 * 60_000;
/** Pesan yang terlalu lama menunggu sudah basi ("jatuh tempo hari ini"), jadi tidak dikirim. */
export const QUEUE_EXPIRY_MS = 48 * 3_600_000;
export const GAP_MIN_SEC = 60;
export const GAP_MAX_SEC = 150;
export const DAILY_CAP_MIN = 1;
export const DAILY_CAP_MAX = 200;
const FAILURE_STREAK = 3;
/** Nomor tanpa WhatsApp wajar muncul sesekali; deretan panjang tanpa satu pun terkirim bisa berarti salah deteksi. */
const UNSENT_STREAK = 5;
const FAILURE_PAUSE_MS = 30 * 60_000;

export const STALE_ERROR = "Ekstensi tidak melaporkan hasil kirim. Periksa di WhatsApp sebelum mengirim ulang.";
export const INVALID_NUMBER_ERROR = "Nomor tidak valid: tidak terdaftar di WhatsApp";

export const isInvalidNumber = (o: { phone: string; waInvalidPhone: string | null }) => o.waInvalidPhone === o.phone;

/** Jeda setelah sebuah pesan: berbeda tiap pesan tetapi tetap (diturunkan dari id). */
export function gapSeconds(id: string): number {
  let sum = 0;
  for (const c of id) sum = (sum * 31 + c.charCodeAt(0)) % 100_003;
  return GAP_MIN_SEC + (sum % (GAP_MAX_SEC - GAP_MIN_SEC + 1));
}

export function secondsUntilNext(last: { id: string; claimedAt: Date | null } | undefined, now: Date): number {
  if (!last?.claimedAt) return 0;
  return Math.max(0, Math.ceil((last.claimedAt.getTime() + gapSeconds(last.id) * 1000 - now.getTime()) / 1000));
}

/** @param recent pesan yang sudah ada hasilnya, terbaru dulu. Mengembalikan akhir jeda otomatis, atau null. */
export function pausedUntil(recent: { status: string; claimedAt: Date | null }[], now: Date): Date | null {
  const latest = recent.slice(0, FAILURE_STREAK);
  const failing = latest.length === FAILURE_STREAK && latest.every((m) => m.status === "FAILED" || m.status === "UNVERIFIED");
  const window = recent.slice(0, UNSENT_STREAK);
  const nothingSent = window.length === UNSENT_STREAK && window.every((m) => m.status !== "SENT");
  const since = recent[0]?.claimedAt;
  if ((!failing && !nothingSent) || !since) return null;
  const until = new Date(since.getTime() + FAILURE_PAUSE_MS);
  return until > now ? until : null;
}

export const PAUSE_WINDOW = UNSENT_STREAK;
