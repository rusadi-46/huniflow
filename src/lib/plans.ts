// Definisi paket gratis vs berbayar. Satu-satunya sumber kebenaran untuk batas & fitur.
// Ubah angka di sini untuk menyesuaikan harga/batas; UI, landing page, dan validasi server ikut berubah.

import { addMonths, addYears, format, parseISO } from "date-fns";
import { todayJakarta } from "./billing";

export type PlanId = "FREE" | "STARTER" | "PRO";

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  priceMonthly: number; // Rupiah / bulan
  priceYearly: number; // Rupiah / tahun (bayar 10 bulan, gratis 2)
  maxUnits: number;
  maxProperties: number;
  /** Boleh mengubah jadwal pengiriman otomatis (hari kirim, hari pengingat, jam). */
  customSchedule: boolean;
  /** Riwayat Log WhatsApp yang dapat dilihat (hari). */
  waLogDays: number;
  /** Rentang laporan pengeluaran yang dapat dilihat (hari). */
  reportDays: number;
  highlights: string[];
  popular?: boolean;
}

export const PLANS: Record<PlanId, Plan> = {
  FREE: {
    id: "FREE",
    name: "Gratis",
    tagline: "Coba semua alur penagihan tanpa biaya",
    priceMonthly: 0,
    priceYearly: 0,
    maxUnits: 5,
    maxProperties: 1,
    customSchedule: false,
    waLogDays: 30,
    reportDays: 92,
    highlights: [
      "1 properti, hingga 5 kamar",
      "Tagihan, pengingat & kuitansi WhatsApp otomatis",
      "Jadwal standar (H-3, pengingat H, H+3, H+7, H+14)",
      "Halaman bayar penghuni + QRIS/VA",
      "Pencatatan pengeluaran & laba bersih",
      "Log WhatsApp 30 hari terakhir",
    ],
  },
  STARTER: {
    id: "STARTER",
    name: "Mulai",
    tagline: "Untuk pemilik kos yang mulai berkembang",
    priceMonthly: 49_000,
    priceYearly: 490_000,
    maxUnits: 20,
    maxProperties: 3,
    customSchedule: true,
    waLogDays: 180,
    reportDays: 366,
    popular: true,
    highlights: [
      "Hingga 3 properti & 20 kamar",
      "Jadwal pengiriman bisa diatur sendiri",
      "Laporan pengeluaran 1 tahun",
      "Log WhatsApp 6 bulan + kirim ulang pesan gagal",
      "Dukungan via WhatsApp",
    ],
  },
  PRO: {
    id: "PRO",
    name: "Pro",
    tagline: "Untuk pengelola banyak properti",
    priceMonthly: 99_000,
    priceYearly: 990_000,
    maxUnits: 100,
    maxProperties: 20,
    customSchedule: true,
    waLogDays: 731,
    reportDays: 731,
    highlights: [
      "Hingga 20 properti & 100 kamar",
      "Semua fitur paket Mulai",
      "Laporan & log WhatsApp hingga 2 tahun",
      "Dukungan prioritas",
      "Di atas 100 kamar: hubungi kami",
    ],
  },
};

export const PLAN_ORDER: PlanId[] = ["FREE", "STARTER", "PRO"];

export function getPlan(id: string | null | undefined): Plan {
  return PLANS[id as PlanId] ?? PLANS.FREE;
}

type OrgPlanFields = { plan: string; planExpiresAt?: string | null };

/** Paket berbayar yang sudah lewat masa berlakunya diperlakukan sebagai Gratis. */
export function isPlanExpired(org: OrgPlanFields | null | undefined, today = todayJakarta()): boolean {
  return Boolean(org && org.plan !== "FREE" && org.planExpiresAt && org.planExpiresAt < today);
}

/** Paket yang BERLAKU saat ini untuk sebuah usaha (memperhitungkan masa berlaku). */
export function orgPlan(org: OrgPlanFields | null | undefined, today = todayJakarta()): Plan {
  return isPlanExpired(org, today) ? PLANS.FREE : getPlan(org?.plan);
}

/** Jadwal standar yang dipakai paket tanpa fitur jadwal kustom. */
export const DEFAULT_SCHEDULE = {
  invoiceLeadDays: 3,
  reminderOffsets: [0, 3, 7, 14],
  sendHour: 8,
} as const;

/** Jadwal efektif sebuah usaha: kustom hanya jika paketnya mengizinkan. */
export function effectiveSchedule(org: { plan: string; planExpiresAt?: string | null; invoiceLeadDays: number; reminderOffsets: number[]; sendHour: number }) {
  if (orgPlan(org).customSchedule) {
    return { invoiceLeadDays: org.invoiceLeadDays, reminderOffsets: org.reminderOffsets, sendHour: org.sendHour };
  }
  return { invoiceLeadDays: DEFAULT_SCHEDULE.invoiceLeadDays, reminderOffsets: [...DEFAULT_SCHEDULE.reminderOffsets], sendHour: DEFAULT_SCHEDULE.sendHour };
}

/** Batasi awal rentang agar tidak melewati masa simpan paket. Mengembalikan from baru + apakah terpotong. */
export function clampFromToRetention(from: string, today: string, days: number): { from: string; clamped: boolean } {
  const min = new Date(Date.parse(today + "T00:00:00Z") - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return from < min ? { from: min, clamped: true } : { from, clamped: false };
}

/** Tanggal berakhir baru: perpanjang dari masa berlaku saat ini jika masih aktif, kalau tidak dari hari ini. */
export function nextExpiry(current: string | null, period: "MONTHLY" | "YEARLY", today = todayJakarta()): string {
  const base = current && current > today ? current : today;
  const d = parseISO(base);
  return format(period === "YEARLY" ? addYears(d, 1) : addMonths(d, 1), "yyyy-MM-dd");
}

