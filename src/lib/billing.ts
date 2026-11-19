// Logika tagihan murni (tanpa database) — mudah dites.
// Semua tanggal berupa string "YYYY-MM-DD" dalam zona Asia/Jakarta.
import { addDays, addMonths, addYears, differenceInCalendarDays, differenceInCalendarMonths, differenceInCalendarYears, format, parseISO } from "date-fns";

export type Cycle = "DAILY" | "MONTHLY" | "YEARLY";

/** Berapa hari sebelum periode dimulai tagihan sudah dibuat & dikirim (H-3). */
export const INVOICE_LEAD_DAYS = 3;
/** Pengingat dikirim pada hari jatuh tempo, lalu H+3, H+7, H+14 jika belum lunas. */
export const REMINDER_OFFSETS = [0, 3, 7, 14] as const;

const fmt = (d: Date) => format(d, "yyyy-MM-dd");
const parse = (s: string) => parseISO(s);

/** Tanggal hari ini di Asia/Jakarta, "YYYY-MM-DD". */
export function todayJakarta(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);
}

export function addDaysStr(date: string, days: number): string {
  return fmt(addDays(parse(date), days));
}

export function daysBetween(from: string, to: string): number {
  return differenceInCalendarDays(parse(to), parse(from));
}

/**
 * Awal periode berikutnya. Dihitung dari tanggal mulai sewa (anchor) supaya
 * tidak "bergeser": sewa mulai 31 Jan -> 28/29 Feb -> 31 Mar -> 30 Apr.
 */
export function nextPeriodStart(anchor: string, current: string, cycle: Cycle): string {
  const a = parse(anchor);
  const c = parse(current);
  switch (cycle) {
    case "DAILY":
      return fmt(addDays(c, 1));
    case "MONTHLY": {
      const k = differenceInCalendarMonths(c, a);
      return fmt(addMonths(a, k + 1));
    }
    case "YEARLY": {
      const k = differenceInCalendarYears(c, a);
      return fmt(addYears(a, k + 1));
    }
  }
}

export function periodEnd(anchor: string, start: string, cycle: Cycle): string {
  return addDaysStr(nextPeriodStart(anchor, start, cycle), -1);
}

export interface LeaseForBilling {
  startDate: string;
  endDate: string | null;
  nextBillDate: string;
  cycle: Cycle;
  rentAmount: number;
  extraCharges: { label: string; amount: number }[];
}

export interface PlannedInvoice {
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  items: { label: string; amount: number }[];
  total: number;
}

const CYCLE_LABEL: Record<Cycle, string> = { DAILY: "harian", MONTHLY: "bulanan", YEARLY: "tahunan" };

/**
 * Daftar tagihan yang perlu dibuat untuk satu sewa pada `today`
 * (termasuk mengejar periode yang terlewat), dan nilai nextBillDate yang baru.
 */
export function planInvoices(
  lease: LeaseForBilling,
  today: string,
  leadDays = INVOICE_LEAD_DAYS,
  maxPeriods = 24,
): { invoices: PlannedInvoice[]; nextBillDate: string } {
  const horizon = addDaysStr(today, leadDays);
  const invoices: PlannedInvoice[] = [];
  let cursor = lease.nextBillDate;

  while (cursor <= horizon && invoices.length < maxPeriods) {
    if (lease.endDate && cursor > lease.endDate) break;
    const end = periodEnd(lease.startDate, cursor, lease.cycle);
    const items = [
      { label: `Sewa ${CYCLE_LABEL[lease.cycle]}`, amount: lease.rentAmount },
      ...lease.extraCharges.filter((c) => c.amount > 0).map((c) => ({ label: c.label, amount: c.amount })), // hanya label+jumlah: id biaya sewa tidak boleh bocor jadi id item tagihan
    ];
    invoices.push({
      periodStart: cursor,
      periodEnd: lease.endDate && end > lease.endDate ? lease.endDate : end,
      dueDate: cursor, // kos umumnya bayar di awal periode
      items,
      total: items.reduce((s, i) => s + i.amount, 0),
    });
    cursor = nextPeriodStart(lease.startDate, cursor, lease.cycle);
  }
  return { invoices, nextBillDate: cursor };
}

/**
 * Apakah tagihan belum lunas perlu diingatkan hari ini?
 * Tahan banting jika cron sempat tidak jalan: memakai offset terbesar yang sudah lewat.
 */
export function isReminderDue(
  dueDate: string,
  today: string,
  lastRemindedAt: string | null,
  offsets: readonly number[] = REMINDER_OFFSETS,
): boolean {
  const overdue = daysBetween(dueDate, today);
  if (overdue < 0) return false;
  const offset = [...offsets].sort((a, b) => b - a).find((o) => o <= overdue);
  if (offset === undefined) return false;
  const threshold = addDaysStr(dueDate, offset);
  return !lastRemindedAt || lastRemindedAt < threshold;
}

// ---- Format & util ----

export function formatRupiah(n: number): string {
  return "Rp" + new Intl.NumberFormat("id-ID").format(n);
}

/** "1 Nov 2026" */
export function formatTanggalRingkas(date: string): string {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(parse(date + "T00:00:00Z"));
}

export function formatTanggal(date: string): string {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    parse(date + "T00:00:00Z"),
  );
}

/** Normalisasi nomor HP Indonesia ke format 62xxxxxxxxxx. Null jika tidak valid. */
export function normalizePhone(input: string): string | null {
  let p = input.replace(/[^\d+]/g, "");
  if (p.startsWith("+")) p = p.slice(1);
  if (p.startsWith("0")) p = "62" + p.slice(1);
  else if (p.startsWith("8")) p = "62" + p;
  return /^628\d{7,12}$/.test(p) ? p : null;
}

export function invoiceNumber(periodStart: string, rand: string): string {
  return `INV-${periodStart.slice(0, 4)}${periodStart.slice(5, 7)}-${rand.toUpperCase()}`;
}
