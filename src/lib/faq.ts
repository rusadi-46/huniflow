// FAQ publik: dipakai halaman (terlihat pengguna) DAN JSON-LD FAQPage (mesin pencari & AI).
// Jawaban dibuat ringkas, faktual, dan berdiri sendiri supaya mudah dikutip.
import { formatRupiah } from "./billing";
import { PLANS } from "./plans";

export const FAQ: { q: string; a: string }[] = [
  {
    q: "Apa itu HuniFlow?",
    a: "HuniFlow adalah aplikasi web untuk pemilik kos dan kontrakan di Indonesia yang menagih penghuni otomatis lewat WhatsApp. Tagihan, pengingat, dan kuitansi terkirim sendiri, penghuni membayar lewat QRIS atau virtual account, dan status lunas tercatat otomatis.",
  },
  {
    q: "Apakah penghuni perlu menginstal aplikasi?",
    a: "Tidak. Penghuni menerima pesan WhatsApp berisi link. Dari link itu mereka melihat rincian tagihan, membayar, dan mengunduh kuitansi tanpa login atau instal apa pun.",
  },
  {
    q: "Berapa biaya HuniFlow?",
    a: `Paket Gratis untuk 1 properti dan ${PLANS.FREE.maxUnits} kamar tanpa batas waktu. Paket Mulai ${formatRupiah(PLANS.STARTER.priceMonthly)} per bulan untuk ${PLANS.STARTER.maxUnits} kamar, dan paket Pro ${formatRupiah(PLANS.PRO.priceMonthly)} per bulan untuk ${PLANS.PRO.maxUnits} kamar. Bayar tahunan hemat setara 2 bulan.`,
  },
  {
    q: "Apakah HuniFlow mengambil komisi dari uang sewa?",
    a: "Tidak. HuniFlow memakai harga langganan tetap dan tidak memotong uang sewa. Biaya pemrosesan pembayaran QRIS atau virtual account yang dikenakan penyedia pembayaran berlaku terpisah.",
  },
  {
    q: "Kapan tagihan dan pengingat dikirim?",
    a: "Secara standar tagihan dikirim 3 hari sebelum jatuh tempo, lalu pengingat pada hari jatuh tempo, H+3, H+7, dan H+14 jika belum lunas. Pengguna paket Mulai dan Pro dapat mengatur hari kirim, hari pengingat, dan jam pengiriman sendiri.",
  },
  {
    q: "Apakah bisa untuk kontrakan dan sewa harian atau tahunan?",
    a: "Bisa. HuniFlow mendukung kos dan kontrakan dengan siklus sewa harian, bulanan, atau tahunan, lengkap dengan deposit dan biaya tambahan rutin seperti wifi atau parkir.",
  },
  {
    q: "Bagaimana keamanan data saya?",
    a: "Data setiap usaha terpisah dan hanya dapat diakses pemiliknya. Kata sandi disimpan dalam bentuk hash bcrypt, sesi memakai cookie httpOnly, koneksi memakai HTTPS, dan percobaan login dibatasi untuk mencegah tebak sandi.",
  },
];
