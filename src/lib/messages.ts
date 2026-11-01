// Template pesan WhatsApp (bahasa sopan, singkat).
import { formatRupiah, formatTanggal } from "./billing";

interface Ctx {
  occupantName: string;
  propertyName: string;
  unitName: string;
  total: number;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  payUrl: string;
}

const footer = "\n\n_Dikirim via HuniFlow_";

export function invoiceMessage(c: Ctx): string {
  return (
    `Halo ${c.occupantName} 👋\n\n` +
    `Tagihan sewa *${c.unitName}* di ${c.propertyName}\n` +
    `Periode: ${formatTanggal(c.periodStart)} – ${formatTanggal(c.periodEnd)}\n` +
    `Total: *${formatRupiah(c.total)}*\n` +
    `Jatuh tempo: ${formatTanggal(c.dueDate)}\n\n` +
    `Bayar lewat QRIS / transfer di sini:\n${c.payUrl}` +
    footer
  );
}

export function reminderMessage(c: Ctx, daysOverdue: number, outstanding?: { count: number; total: number }): string {
  const when = daysOverdue === 0 ? "jatuh tempo *hari ini*" : `sudah lewat *${daysOverdue} hari* dari jatuh tempo`;
  const backlog = outstanding
    ? `Total tunggakan: *${formatRupiah(outstanding.total)}* (${outstanding.count} tagihan).\n`
    : "";
  return (
    `Halo ${c.occupantName}, pengingat ramah 🙏\n\n` +
    `Tagihan sewa *${c.unitName}* sebesar *${formatRupiah(c.total)}* ${when}.\n` +
    backlog +
    `\n` +
    `Bayar di sini:\n${c.payUrl}\n\n` +
    `Abaikan pesan ini jika sudah membayar.` +
    footer
  );
}

export function receiptMessage(c: Ctx): string {
  return (
    `Terima kasih ${c.occupantName} ✅\n\n` +
    `Pembayaran *${formatRupiah(c.total)}* untuk ${c.unitName} ` +
    `(${formatTanggal(c.periodStart)} – ${formatTanggal(c.periodEnd)}) sudah kami terima.\n\n` +
    `Kuitansi: ${c.payUrl}` +
    footer
  );
}
