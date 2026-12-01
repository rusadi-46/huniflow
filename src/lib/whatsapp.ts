// Pengiriman WhatsApp.
// - FONNTE_TOKEN diset  -> kirim via Fonnte (gateway lokal, cocok untuk MVP)
// - tidak diset          -> mode simulasi: pesan hanya dicetak ke log
// Usaha yang mengaktifkan ekstensi browser tidak lewat sini (lihat services/wa-queue.ts).
// Untuk skala besar, ganti implementasi ini dengan WhatsApp Business Cloud API resmi.

export interface SendResult {
  ok: boolean;
  error?: string;
  queued?: boolean; // menunggu dikirim ekstensi browser, belum terkirim
}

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
