// Pengiriman WhatsApp lewat nomor platform (channel PLATFORM).
// - FONNTE_TOKEN diset  -> kirim via Fonnte
// - tidak diset          -> mode simulasi: pesan hanya dicetak ke log
// Channel lain (MANUAL lewat HP, GATEWAY lewat WA Web pemilik) ada di lib/services/wa.ts.

export interface SendResult {
  ok: boolean;
  error?: string;
}

export const isPlatformSimulated = () => !process.env.FONNTE_TOKEN;

export async function sendWhatsApp(to: string, message: string): Promise<SendResult> {
  const token = process.env.FONNTE_TOKEN;
  if (!token) {
    console.log(`[WA simulasi] -> ${to}\n${message}\n`);
    return { ok: true };
  }
  try {
    const res = await fetch("https://api.fonnte.com/send", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ target: to, message, countryCode: "62" }),
    });
    const data = (await res.json().catch(() => ({}))) as { status?: boolean; reason?: string };
    if (!res.ok || data.status === false) return { ok: false, error: data.reason ?? `HTTP ${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Link "click to chat" resmi WhatsApp. Di HP membuka aplikasi WhatsApp, di laptop membuka WhatsApp Web,
 * dengan nomor tujuan dan isi pesan sudah terisi. Pengirim tinggal menekan tombol Kirim. Gratis.
 */
export function waLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}
