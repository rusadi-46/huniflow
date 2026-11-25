# HuniFlow — MVP

Tagih penghuni kos otomatis lewat WhatsApp. Penghuni bayar lewat QRIS/VA, status lunas dan kuitansi tercatat sendiri.

**Dokumentasi:** alur aplikasi dan hak akses per peran ada di [`docs/ALUR-DAN-AKSES.md`](docs/ALUR-DAN-AKSES.md).

**Stack:** Next.js 15 (App Router, Server Actions) · TypeScript · PostgreSQL + Drizzle ORM · Tailwind CSS 4 · Fonnte (WhatsApp) · Xendit (pembayaran)

## Fitur yang sudah jalan

- Daftar/masuk pemilik kos (sesi JWT di cookie httpOnly), multi-tenant per organisasi
- Properti & kamar (tambah banyak sekaligus: `1-10` atau `A1, A2`), batas 5 kamar untuk paket gratis
- Penghuni & sewa: harian/bulanan/tahunan, deposit, biaya tambahan rutin (wifi, parkir)
- **Tagihan otomatis H-3** setiap periode, termasuk mengejar periode yang terlewat; tanggal tidak bergeser (sewa mulai 31 Jan → 28 Feb → 31 Mar)
- **WhatsApp otomatis**: tagihan, pengingat (H, H+3, H+7, H+14; satu pesan per penghuni dengan total tunggakan), kuitansi
- **3 cara kirim WhatsApp** (dipilih tiap usaha di Pengaturan):
  - *Manual lewat HP* (gratis): pesan masuk antrean **Kirim WA**; satu ketukan membuka WhatsApp dengan nomor & isi terisi (link `wa.me`). Mode **kirim berurutan** untuk banyak penghuni.
  - *Otomatis lewat WA Web pemilik* (gratis): layanan [`wa-gateway`](wa-gateway/README.md), scan QR sekali, kirim di belakang layar dengan jeda aman. Gagal → otomatis pindah ke antrean manual.
  - *Otomatis lewat nomor platform* (Fonnte).
- **Kirim WA massal** dari halaman Tagihan: centang beberapa tagihan atau "kirim ke semua belum bayar" (1 pesan per penghuni).
- Halaman publik penghuni `/pay/[token]` (tanpa login): rincian, tombol bayar, kuitansi
- Webhook Xendit idempoten (pembayaran ganda tidak tercatat dua kali)
- Tandai lunas manual (tunai/transfer), kirim ulang WA, batalkan tagihan
- Dashboard: kamar terisi, total tunggakan, pemasukan & laba bersih bulan ini
- Catat pengeluaran per kategori

## Menjalankan di komputer sendiri

Butuh Node.js 20+ dan PostgreSQL (lokal, atau gratis di [Supabase](https://supabase.com)/[Neon](https://neon.tech)).

```bash
npm install
cp .env.example .env.local      # lalu isi DATABASE_URL dan AUTH_SECRET
npm run db:migrate              # buat tabel
npm run dev                     # buka http://localhost:3000
```

Tanpa `FONNTE_TOKEN` dan `XENDIT_SECRET_KEY`, aplikasi berjalan dalam **mode simulasi**: pesan WA dicetak di terminal, dan halaman penghuni punya tombol "Simulasi bayar" (jika `ALLOW_SIMULATED_PAYMENT=true`).

Jalankan penagihan harian secara manual:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/daily
```

## Menghubungkan layanan sungguhan

| Layanan | Langkah |
| --- | --- |
| **WhatsApp (Fonnte)** | Daftar di fonnte.com, hubungkan nomor WA khusus bisnis, salin token ke `FONNTE_TOKEN`. Pakai nomor terpisah dari nomor pribadi. |
| **Xendit** | Buat akun di dashboard.xendit.co (mode Test dulu). Salin Secret Key ke `XENDIT_SECRET_KEY`. Di Settings → Callbacks → *Invoices paid*, isi URL `https://domainmu/api/webhooks/xendit` dan salin *Verification token* ke `XENDIT_CALLBACK_TOKEN`. |
| **Cron** | `vercel.json` memanggil `/api/cron/daily` **setiap jam**; tiap usaha diproses pada jam kirim pilihannya (menu Jadwal Otomatis). Cron per jam butuh Vercel Pro. Di paket Hobby (maks. sekali sehari) ubah schedule jadi `0 1 * * *` (jam 08.00 WIB) atau panggil endpoint tiap jam dari cron eksternal. Set env `CRON_SECRET`. |
| **Upgrade paket** | Set `NEXT_PUBLIC_SUPPORT_WA` (mis. `62812xxxx`) agar tombol upgrade di menu Paket membuka WhatsApp tim. Upgrade diaktifkan manual: `update organizations set plan='STARTER' where id=...`. |

## Deploy ke Vercel

1. Push ke GitHub, import di vercel.com.
2. Isi semua env dari `.env.example` (`APP_URL` = domain Vercel kamu, `ALLOW_SIMULATED_PAYMENT=false`).
3. Jalankan `npm run db:migrate` sekali dari komputer dengan `DATABASE_URL` production.

## Deploy ke shared hosting (cPanel)

Panduan lengkap (Node.js App, PostgreSQL, env, cron, troubleshooting) ada di [`docs/DEPLOY-SHARED-HOSTING.md`](docs/DEPLOY-SHARED-HOSTING.md).

## Struktur kode

```
src/
  db/schema.ts               skema data (organisasi → properti → unit → sewa → tagihan → pembayaran)
  lib/billing.ts             logika tagihan murni + tes (billing.test.ts)
  lib/services/invoices.ts   generate tagihan, pengingat, tandai lunas, kirim WA
  lib/whatsapp.ts            adapter Fonnte + link wa.me
  lib/services/wa.ts         pilih channel kirim (PLATFORM / MANUAL / GATEWAY) + antrean manual
  lib/wa-gateway.ts          klien HTTP ke wa-gateway
wa-gateway/                  layanan WA Web gratis (Node, Baileys), dijalankan terpisah
  lib/payment.ts             adapter Xendit
  lib/messages.ts            template pesan WA
  app/(auth)/                daftar, masuk
  app/dashboard/             halaman pemilik + server actions
  app/pay/[token]/           halaman publik penghuni
  app/api/cron/daily/        penagihan & pengingat harian
  app/api/webhooks/xendit/   konfirmasi pembayaran
drizzle/                     file migrasi SQL
```

Skema sengaja dibuat generik (`Property.type` = KOS / KONTRAKAN / PERUMAHAN) supaya mesin tagihan yang sama bisa dipakai untuk produk perumahan nanti.

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server pengembangan |
| `npm test` | Tes logika tagihan |
| `npm run db:generate` | Buat migrasi setelah mengubah `schema.ts` |
| `npm run db:migrate` | Terapkan migrasi |
| `npm run db:studio` | Lihat isi database di browser |

## Berikutnya (fase 2)

- Impor penghuni dari Excel/CSV
- Input meteran listrik/air per kamar → tagihan otomatis
- Laporan keluhan penghuni lewat link WA
- Pembayaran langganan HuniFlow (upgrade dari paket gratis)


## Paket & batas

Definisi paket (harga, batas kamar/properti, fitur) ada di satu file: `src/lib/plans.ts`. Landing page, halaman `/harga`, menu Paket, dan validasi server semuanya membaca dari sana.

## Keamanan

- Header keamanan (CSP, HSTS di production, X-Frame-Options, Referrer-Policy, Permissions-Policy) di `next.config.ts`.
- Login/daftar dibatasi percobaannya (tabel `rate_limits`), kata sandi bcrypt cost 12, respons waktu seragam untuk email tak terdaftar.
- Token cron & webhook dibandingkan dengan `timingSafeEqual`.
- Link `/pay/[token]` tidak diindeks dan tidak mengirim Referer.
# huniflow
# huniflow
# huniflow
