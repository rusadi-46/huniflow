# Akun Demo Huniflow

Akun ini dibuat oleh `npm run seed:demo` untuk demo ke client. Hanya untuk lokal atau staging; skrip menolak jalan di production.

- Halaman login: `/login` (lokal: http://localhost:3000/login)
- Password semua akun: `Demo12345!`

| Akun | Peran | Paket | Skenario demo |
|---|---|---|---|
| `pro@demo.huniflow.test` | OWNER | Pro | Data paling lengkap. Dipakai untuk demo utama. |
| `gratis@demo.huniflow.test` | OWNER | Gratis | Kuota penuh dan ada 1 pengajuan upgrade yang menunggu. |
| `mulai@demo.huniflow.test` | OWNER | Mulai | Hampir kedaluwarsa (H-5). |
| `kadaluarsa@demo.huniflow.test` | OWNER | Mulai (lewat masa berlaku) | Otomatis turun ke paket Gratis. |

## Akun admin

Seed tidak membuat akun admin. Buat dengan:

```bash
npm run admin:create
```

## Mengelola data demo

```bash
npm run seed:demo             # buat ulang data demo (akun demo lama dihapus dulu)
npm run seed:demo -- --clean  # hapus data demo saja
```

Seed bersifat idempoten: menjalankannya berulang tidak menggandakan data.

## Catatan

- Jangan memakai password ini untuk akun asli.
- Data (properti, penghuni, invoice, pembayaran, pesan WhatsApp) memakai tanggal relatif terhadap hari seed dijalankan. Jalankan ulang seed sebelum demo agar tanggal jatuh tempo tetap wajar.
- Pesan WhatsApp pada data demo hanya log, tidak benar-benar terkirim.
