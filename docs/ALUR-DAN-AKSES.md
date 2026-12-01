# HuniFlow — Alur Aplikasi & Hak Akses

HuniFlow menagih penghuni kos dan kontrakan otomatis lewat WhatsApp. Aplikasi memisahkan tiga area akses: halaman publik, dashboard klien, dan panel admin.

## 1. Peran

| Peran | Cara masuk | Area | Catatan |
| --- | --- | --- | --- |
| Tamu | Tanpa login | Landing, Harga, Login, Daftar | Halaman publik, boleh diindeks |
| Penghuni | Link bayar `/pay/[token]` | Satu tagihan atau kuitansi | Tanpa akun, token acak, tidak diindeks |
| Pemilik | Daftar sendiri di `/register` | Dashboard klien, semua menu | Satu akun terikat ke satu usaha |
| Admin platform | Dibuat lewat `npm run admin:create`, email ada di `ADMIN_EMAILS` | Hanya `/admin` | Tidak bisa membuka dashboard klien |

Sesi memakai cookie `huniflow_session` (JWT, berlaku 30 hari). Semua data dibatasi per usaha (`organizationId`).

## 2. Akses halaman per peran

| Halaman | Tamu | Pemilik | Admin |
| --- | --- | --- | --- |
| `/`, `/harga`, `robots.txt`, `sitemap.xml`, `llms.txt` | Boleh | Boleh | Boleh |
| `/login`, `/register` | Boleh | Dialihkan ke `/dashboard` | Dialihkan ke `/admin` |
| `/pay/[token]` | Boleh jika token benar, selain itu 404 | Sama | Sama |
| `/dashboard/*` (Ringkasan, Tagihan, Penghuni, Properti & Kamar, Pengeluaran, Log WhatsApp, Jadwal Otomatis, Paket & Langganan) | Ke `/login` | Boleh | Dialihkan ke `/admin` |
| `/admin`, `/admin/clients/[id]` | Ke `/login` | 404 | Boleh |
| `/api/cron/daily` | 401 tanpa `CRON_SECRET` | 401 | 401 |
| `/api/webhooks/xendit` | 401 tanpa token callback | 401 | 401 |

Lapisan pemeriksaan, dari luar ke dalam:

1. `src/proxy.ts` menolak permintaan ke `/dashboard/*` dan `/admin/*` yang tidak punya sesi valid.
2. `dashboard/layout.tsx` mengalihkan admin ke `/admin`.
3. `admin/layout.tsx` dan setiap aksi admin memanggil `requireAdmin()`, yang menjawab 404 untuk selain admin.
4. Aksi sensitif di dashboard memanggil `requireOwner()`; semua query dan aksi dibatasi ke `organizationId` sesi.

## 3. Izin aksi

| Aksi | Pemilik | Admin (atas nama klien) |
| --- | --- | --- |
| Tambah properti | Ya, sesuai batas paket | Ya, dicatat di audit |
| Tambah kamar (satu atau banyak, contoh `1-10`) | Ya, sesuai batas paket | Ya, dicatat di audit |
| Hapus kamar | Ya, jika tidak ada penghuni aktif | Tidak |
| Tambah penghuni dan sewa | Ya | Ya, dicatat di audit |
| Tandai penghuni keluar | Ya | Tidak |
| Tandai tagihan lunas manual (tunai atau transfer) | Ya | Tidak |
| Kirim ulang tagihan atau pesan WhatsApp yang gagal | Ya | Tidak |
| Batalkan tagihan, buat tagihan sekarang | Ya | Tidak |
| Catat pengeluaran | Ya | Ya, dicatat di audit |
| Hapus pengeluaran | Ya | Tidak |
| Ubah jadwal otomatis, jalankan jadwal sekarang | Ya (jadwal kustom: paket Mulai ke atas) | Tidak |
| Ajukan upgrade paket | Ya, maksimal 5 per hari, satu pengajuan menunggu per usaha | Tidak |
| Setujui atau tolak pengajuan | Tidak | Ya |
| Ubah paket langsung (hadiah, perpanjangan, turun ke Gratis) | Tidak | Ya |
| Lihat daftar klien dan detailnya | Tidak | Ya |

Aksi bantu input admin (`admin/actions.ts`) memakai fungsi layanan yang sama dengan dashboard klien (`lib/services/manage.ts`), jadi batas paket dan validasi berlaku sama. Setiap aksi dicatat di tabel `admin_audit` (email admin, klien, jenis aksi, rincian).

## 4. Alur pemilik

1. **Daftar** di `/register`: nama, nama usaha, email, nomor WhatsApp, kata sandi minimal 8 karakter. Dibatasi 5 pendaftaran per jam per IP. Email admin tidak bisa dipakai mendaftar. Setelah berhasil, masuk ke `/dashboard/properties?welcome=1`.
2. **Buat properti** (kos, kontrakan, atau perumahan).
3. **Tambah kamar**, boleh banyak sekaligus (`1A, 1B, 1C` atau `1-10`) dengan harga sewa bawaan.
4. **Tambah penghuni**: pilih kamar kosong, isi nama, WhatsApp, siklus sewa (harian, bulanan, tahunan), tanggal mulai, deposit, dan biaya tambahan rutin. Tagihan pertama otomatis dibuat dan dikirim jika jatuh temponya masuk jendela kirim (H-3 untuk paket Gratis).
5. **Pantau** di Ringkasan (kamar terisi, menunggak, masuk bulan ini, laba bersih), Tagihan, Log WhatsApp, dan Pengeluaran (filter bulan, rentang tanggal, kategori).
   Semua daftar bisa dicari lewat kotak Cari (parameter `?q=`): Tagihan (nama, kamar, nomor WA, no. tagihan), Penghuni (nama, kamar, properti, nomor WA), Properti & Kamar (properti, kamar, penghuni), Pengeluaran (catatan, kategori), dan Log WhatsApp (nama, nomor). Nomor boleh diketik `08xx`; di database tersimpan `628xx`.
   Daftar panjang dipecah per halaman (`?page=N`): Tagihan 10, Penghuni 10, Pengeluaran 15, Log WhatsApp 15 per halaman, dan daftar klien di panel admin 10. Di Ringkasan, "Belum bayar" hanya menampilkan 5 teratas (yang paling lama menunggak) dengan tautan ke Tagihan.
6. **Penghuni keluar**: tandai di Penghuni; kamar kembali kosong dan tagihan berikutnya berhenti.

Checklist "Mulai dalam 3 langkah" tampil di Ringkasan selama belum ada kamar terisi. Kesalahan validasi tampil di dalam form dan isian dipertahankan. Login dibatasi 8 percobaan per 15 menit per email dan 30 per 15 menit per IP.

## 5. Penagihan otomatis dan jadwal

Satu cron per jam (`/api/cron/daily`, dilindungi `CRON_SECRET`) memproses setiap usaha hanya pada jam kirimnya, sekali sehari. Tiap usaha diklaim secara atomik lewat kolom `schedule_last_run_on`, jadi cron yang terpicu dua kali tidak mengirim ganda.

```mermaid
flowchart LR
  A[Cron tiap jam] --> B{Jam kirim usaha?}
  B -- tidak --> S[Lewati, tunggu jam berikutnya]
  B -- ya --> C[Klaim hari ini<br/>sekali per hari per usaha]
  C --> D[Buat tagihan H-n]
  D --> E[Kirim tagihan WhatsApp]
  E --> F[Kirim pengingat<br/>H+0, H+3, H+7, H+14]
  F --> G[Catat di Log WhatsApp]
```

| Pengaturan | Gratis | Mulai dan Pro |
| --- | --- | --- |
| Jam kirim | Standar (08.00 WIB) | Bebas 00 sampai 23 |
| Tagihan dikirim | H-3 sebelum jatuh tempo | H-0 sampai H-30 |
| Pengingat terlambat | H+0, H+3, H+7, H+14 | Pilih sendiri, maksimal 10 hari |
| Kuitansi otomatis setelah lunas | Ya | Bisa dimatikan |

Pemilik bisa menekan "Jalankan sekarang" di Jadwal Otomatis atau "Buat tagihan sekarang" di Tagihan untuk memicu proses tanpa menunggu jam kirim. Pesan yang gagal bisa dikirim ulang dari Log WhatsApp; pengiriman ulang ditolak jika tagihannya sudah lunas.

## 6. Pembayaran penghuni

1. Penghuni membuka `/pay/[token]`: rincian tagihan, periode, jatuh tempo, status. Halaman ini tidak diindeks dan tidak mengirim referrer.
2. Tombol bayar membuat link gateway (Xendit) bila kunci gateway terpasang. Tanpa gateway, pembayaran simulasi hanya aktif jika `ALLOW_SIMULATED_PAYMENT=true` (khusus pengujian).
3. Xendit memanggil `/api/webhooks/xendit`. Token callback diperiksa dengan perbandingan aman-timing, payload divalidasi, dan hanya status PAID atau SETTLED diproses.
4. Pembayaran kurang dari total ditolak (400, "underpaid"); tagihan tetap belum lunas.
5. Pembayaran valid mengubah tagihan UNPAID menjadi PAID dalam satu transaksi, mencatat satu baris pembayaran, lalu mengirim kuitansi jika kuitansi otomatis aktif. Webhook atau klik ganda yang datang belakangan tidak mencatat pembayaran kedua.
6. Jalur alternatif: pemilik menandai lunas manual (tunai atau transfer) dari halaman Tagihan; hasilnya sama, termasuk kuitansi.

Pemasukan di Ringkasan dihitung dari baris pembayaran bulan berjalan (zona WIB); laba bersih = pemasukan dikurangi pengeluaran bulan itu.

## 7. Upgrade paket dan panel admin

Upgrade berjalan manual: pemilik mengajukan, admin memastikan uang masuk di luar aplikasi, lalu menyetujui.

```mermaid
sequenceDiagram
  actor P as Pemilik
  participant S as Sistem
  actor A as Admin
  P->>S: Ajukan paket (Mulai/Pro, bulanan/tahunan)
  S->>A: Pengajuan menunggu di /admin
  A->>P: Minta bayar lewat WhatsApp
  alt Disetujui
    A->>S: Setujui
    S->>P: Paket aktif, masa berlaku diatur
  else Ditolak
    A->>S: Tolak + catatan
    S->>P: Catatan tampil di riwayat pengajuan
  end
```

- Nominal dihitung server, bukan dari form. Satu pengajuan menunggu per usaha; maksimal 5 pengajuan per hari.
- Jika paket yang sama masih aktif, masa berlaku bertambah dari tanggal berakhir.
- Setelah masa berlaku lewat, usaha otomatis kembali ke batas Gratis. Data tidak dihapus.

**Panel admin**

- **Ringkasan:** total usaha, gratis, berbayar aktif, pengajuan menunggu, perkiraan MRR. Akun admin sendiri tidak dihitung.
- **Daftar klien:** filter Semua, Gratis, Berbayar, Hampir habis, Kedaluwarsa, plus pencarian; ubah paket langsung dengan durasi 0 sampai 36 bulan (Gratis menghapus masa berlaku).
- **Detail klien** (`/admin/clients/[id]`): properti dan kamar, penghuni aktif, tagihan terbaru, pengeluaran, riwayat audit.
- **Bantu input:** spanduk "Mode bantuan admin" dan tampilan berbeda dari dashboard klien. Admin menambah properti, kamar, penghuni, dan pengeluaran atas nama klien; batas paket tetap berlaku dan setiap aksi tercatat di audit.

## 8. Paket, keamanan, dan data demo

| Paket | Bulanan | Tahunan | Properti | Kamar | Log WhatsApp | Laporan |
| --- | --- | --- | --- | --- | --- | --- |
| Gratis | Rp0 | Rp0 | 1 | 5 | 30 hari | 92 hari |
| Mulai | Rp49.000 | Rp490.000 | 3 | 20 | 180 hari | 366 hari |
| Pro | Rp99.000 | Rp990.000 | 20 | 100 | 731 hari | 731 hari |

Batas properti dan kamar dicek di server dengan kunci per usaha, jadi klik ganda tidak bisa melewatinya.

**Keamanan**

- Kata sandi: bcrypt cost 12; hash tiruan untuk email yang tidak ada agar waktu respons sama.
- Cookie sesi `httpOnly`, `sameSite=lax`, `secure` di production.
- Pembatasan laju di database: login, pendaftaran, pengajuan upgrade.
- Token cron dan webhook dibandingkan dengan fungsi aman-timing.
- Header keamanan (CSP, X-Frame-Options DENY, HSTS di production). `/dashboard`, `/admin`, `/api` mengirim `noindex` dan `no-store`.
- Halaman admin menjawab 404 untuk selain admin.

**Data demo untuk pengujian** — `npm run seed:demo` (menolak jalan di production; `-- --clean` menghapus data demo). Kata sandi semua akun: `Demo12345!`.

| Akun | Peran dan paket | Dipakai untuk menguji |
| --- | --- | --- |
| `pro@demo.huniflow.test` | Pemilik, Pro | Semua halaman dengan data lengkap |
| `gratis@demo.huniflow.test` | Pemilik, Gratis | Kuota penuh dan pengajuan menunggu |
| `mulai@demo.huniflow.test` | Pemilik, Mulai | Hampir kedaluwarsa dan jadwal kustom |
| `kadaluarsa@demo.huniflow.test` | Pemilik, Mulai lewat masa berlaku | Turun ke batas Gratis |

Akun admin dibuat dengan `npm run admin:create -- email@domain.com`; emailnya harus ada di `ADMIN_EMAILS`.

## WhatsApp lewat ekstensi browser (nomor masing-masing pemilik)

Menu **WhatsApp Otomatis** (hanya pemilik). Setiap usaha mengirim dari nomornya sendiri.

1. Pemilik menekan **Aktifkan & unduh ekstensi**, memasang paketnya di browser, masuk ke WhatsApp Web, lalu menekan **Mulai**.
2. Selama mode aktif, tagihan, pengingat, dan kuitansi masuk antrean (`wa_queue`), bukan dikirim lewat Fonnte.
3. Ekstensi mengambil satu pesan (`GET /api/wa-browser/next`) dan melapor (`POST /api/wa-browser/result`). Hasilnya
   dicatat di Log WhatsApp.

Aturan: jeda acak 60–150 detik, batas harian per usaha (bawaan 50), berhenti 30 menit setelah 3 kegagalan atau 5
percobaan tanpa satu pun terkirim, pesan menunggu lebih dari 48 jam tidak dikirim, dan tagihan yang sudah lunas atau
dibatalkan tidak ditagih. Pesan yang tidak dilaporkan dalam 3 menit ditandai belum terverifikasi dan tidak diulang
otomatis.

**Nomor tidak valid:** bila WhatsApp menyatakan nomor tidak terdaftar, penghuni ditandai **Nomor tidak valid**,
antrean ke nomor itu dibatalkan, dan kiriman berikutnya ditolak (termasuk lewat Fonnte). Perbaiki lewat **Ubah nomor
WhatsApp** di menu Penghuni, atau tekan **Nomor sudah benar** bila salah deteksi. Deteksi hanya dari ekstensi.

Keamanan: yang disimpan hanya hash token; setiap unduhan membuat token baru. `APP_URL` harus berisi alamat aplikasi
yang bisa diakses komputer pemilik. Cara ini tidak resmi dari WhatsApp, sehingga nomor berisiko dibatasi.

Setelah memperbarui aplikasi, jalankan `npm run db:migrate` (migration `0005_wa_extension`).

Test: `npx vitest run`. Test database ikut berjalan bila `TEST_DATABASE_URL` menunjuk database yang namanya memuat
`test` (tabelnya akan dikosongkan).
