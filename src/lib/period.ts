// Helper rentang tanggal untuk filter laporan (semua string YYYY-MM-DD, zona WIB).
import { addDaysStr } from "./billing";

const pad = (n: number) => String(n).padStart(2, "0");
const MAX_DAYS = 731;

export function isDateStr(v: string | undefined): v is string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Awal & akhir bulan dari "YYYY-MM". */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}` };
}

export function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function inclusiveDays(from: string, to: string): number {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000) + 1;
}

/** Default: bulan berjalan. Tanggal terbalik ditukar; rentang dibatasi 2 tahun. */
export function resolveRange(sp: { from?: string; to?: string }, today: string): { from: string; to: string } {
  if (isDateStr(sp.from) && isDateStr(sp.to)) {
    let [from, to] = sp.from <= sp.to ? [sp.from, sp.to] : [sp.to, sp.from];
    if (inclusiveDays(from, to) > MAX_DAYS) from = addDaysStr(to, -(MAX_DAYS - 1));
    return { from, to };
  }
  return monthRange(today.slice(0, 7));
}

/** Jika rentang tepat satu bulan penuh, kembalikan "YYYY-MM". */
export function fullMonthOf(from: string, to: string): string | null {
  const ym = from.slice(0, 7);
  const r = monthRange(ym);
  return r.from === from && r.to === to ? ym : null;
}

export function presets(today: string) {
  const ym = today.slice(0, 7);
  const last = shiftMonth(ym, -1);
  return [
    { key: "this", label: "Bulan ini", ...monthRange(ym) },
    { key: "last", label: "Bulan lalu", ...monthRange(last) },
    { key: "d30", label: "30 hari terakhir", from: addDaysStr(today, -29), to: today },
    { key: "m3", label: "3 bulan terakhir", from: monthRange(shiftMonth(ym, -2)).from, to: monthRange(ym).to },
    { key: "year", label: "Tahun ini", from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` },
  ];
}

export function formatBulan(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export function formatTanggalPendek(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}
