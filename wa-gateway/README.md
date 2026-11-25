# HuniFlow WA Gateway (gratis)

Layanan kecil yang menyambungkan **WhatsApp milik pemilik kos** ke HuniFlow lewat WhatsApp Web (scan QR, seperti "Perangkat tertaut"). Setelah tersambung, tagihan, pengingat, dan kuitansi terkirim otomatis dari nomor pemilik, tanpa biaya Fonnte.

- Satu gateway melayani banyak usaha (satu sesi WhatsApp per usaha).
- Pesan dikirim **bertahap** dengan jeda acak 4–9 detik, efek "sedang mengetik", dan batas 250 pesan per nomor per hari.
- Hasil tiap pesan dilaporkan ke HuniFlow (`/api/wa/callback`). Pesan yang gagal otomatis pindah ke antrean **Kirim WA** supaya bisa dikirim manual.

> **Penting:** cara ini memakai WhatsApp Web secara tidak resmi (library [Baileys](https://github.com/WhiskeySockets/Baileys)). WhatsApp bisa memblokir nomor yang dipakai untuk spam. Pakai **nomor khusus usaha**, kirim hanya ke penghuni sendiri, dan jangan turunkan jeda/batas harian. Untuk skala besar atau yang butuh jaminan, pakai WhatsApp Business API resmi.

## Kebutuhan

Proses Node.js 20+ yang **menyala terus** (bukan serverless): VPS kecil, PC/mini PC di rumah, atau STB/Android dengan Termux. Vercel dan shared hosting cPanel **tidak cocok** karena prosesnya ditidurkan saat sepi sehingga koneksi WhatsApp putus.

## Menjalankan

```bash
cd wa-gateway
npm install
cp .env.example .env          # isi WA_GATEWAY_TOKEN (openssl rand -hex 24) dan APP_URL
node --env-file=.env server.mjs
```

Agar tetap jalan setelah restart/logout SSH, pakai PM2:

```bash
npm i -g pm2
pm2 start server.mjs --name wa-gateway --node-args="--env-file=.env"
pm2 save && pm2 startup
```

Lalu di `.env` aplikasi HuniFlow:

```
WA_GATEWAY_URL=https://wa.domainkamu.com   # atau http://IP:3001 di jaringan privat
WA_GATEWAY_TOKEN=<sama persis dengan di wa-gateway/.env>
```

Pasang HTTPS (Nginx/Caddy reverse proxy) jika gateway diakses lewat internet. Folder `sessions/` berisi kredensial login WhatsApp: jangan dibagikan, jangan di-commit, dan ikut di-backup.

## Cara pakai (pemilik kos)

1. **Pengaturan → Cara kirim WhatsApp → Otomatis lewat WA Web kamu → Simpan.**
2. Tekan **Sambungkan WhatsApp**, lalu scan QR dari HP: *Setelan → Perangkat tertaut → Tautkan perangkat*.
3. Selesai. Kirim massal dari halaman **Tagihan** (pilih beberapa / semua belum bayar) atau biarkan jadwal otomatis bekerja.

## Uji tanpa WhatsApp sungguhan

```bash
WA_FAKE=1 WA_GATEWAY_TOKEN=<token> APP_URL=http://localhost:3000 node server.mjs
npm test
```

Mode `WA_FAKE=1` menampilkan QR palsu, "tersambung" setelah 4 detik, dan hanya mencetak pesan ke terminal. Nomor yang berakhiran `000` disimulasikan gagal.

## API

Semua endpoint wajib header `Authorization: Bearer <WA_GATEWAY_TOKEN>`.

| Metode | Path | Fungsi |
| --- | --- | --- |
| GET | `/health` | Cek hidup |
| GET | `/sessions/:id` | Status: `disconnected` / `connecting` / `qr` (+ gambar QR) / `connected` (+ nomor) |
| POST | `/sessions/:id/start` | Mulai sesi, munculkan QR |
| POST | `/sessions/:id/logout` | Putuskan & hapus kredensial |
| POST | `/sessions/:id/messages` | `{ messageId, to, text, callbackUrl }` → 202, dikirim bertahap. 409 jika belum tersambung |
