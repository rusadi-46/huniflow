// Identitas situs & URL publik (dipakai SEO, sitemap, JSON-LD, dan CTA upgrade).
export const SITE_NAME = "HuniFlow";
export const SITE_URL = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const SITE_DESCRIPTION =
  "HuniFlow menagih penghuni kos dan kontrakan otomatis lewat WhatsApp. Tagihan, pengingat, dan kuitansi terkirim sendiri; penghuni bayar via QRIS atau virtual account dan pembukuan tercatat otomatis. Gratis untuk 5 kamar.";

/** Nomor WhatsApp yang HANYA dipakai di halaman utama (landing). Bisa diganti lewat env NEXT_PUBLIC_LANDING_WA. */
export const LANDING_WA = (process.env.NEXT_PUBLIC_LANDING_WA || "6285695050439").replace(/\D/g, "");

export function landingWaUrl(message: string): string {
  return `https://wa.me/${LANDING_WA}?text=${encodeURIComponent(message)}`;
}

/** Link WhatsApp bantuan di dalam aplikasi (dashboard). Hanya aktif jika NEXT_PUBLIC_SUPPORT_WA diisi. */
export function supportWaUrl(message: string): string | null {
  const n = process.env.NEXT_PUBLIC_SUPPORT_WA?.replace(/\D/g, "");
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(message)}` : null;
}
