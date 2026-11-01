import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";

export interface LimitResult {
  ok: boolean;
  retryAfterSec: number;
}

/**
 * Pembatas percobaan jendela-tetap berbasis Postgres (atomik, berlaku lintas instance).
 * Mengembalikan ok=false jika `max` percobaan dalam `windowSec` detik terlampaui.
 */
export async function rateLimit(key: string, max: number, windowSec: number): Promise<LimitResult> {
  const rows = await db.execute<{ count: number; retry: number }>(sql`
    insert into rate_limits (key, count, reset_at)
    values (${key}, 1, now() + make_interval(secs => ${windowSec}::int))
    on conflict (key) do update set
      count = case when rate_limits.reset_at <= now() then 1 else rate_limits.count + 1 end,
      reset_at = case when rate_limits.reset_at <= now() then now() + make_interval(secs => ${windowSec}::int) else rate_limits.reset_at end
    returning count, ceil(extract(epoch from (reset_at - now())))::int as retry
  `);
  const row = rows[0];
  // Bersihkan baris kedaluwarsa sesekali (murah, tanpa cron khusus).
  if (Math.random() < 0.02) void db.execute(sql`delete from rate_limits where reset_at < now() - interval '1 day'`);
  return { ok: Number(row.count) <= max, retryAfterSec: Number(row.retry) };
}

export async function resetLimit(key: string) {
  await db.execute(sql`delete from rate_limits where key = ${key}`);
}

/** IP klien dari header proxy (Vercel/Nginx). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export const tooMany = (r: LimitResult) => `Terlalu banyak percobaan. Coba lagi dalam ${Math.max(1, Math.ceil(r.retryAfterSec / 60))} menit.`;
