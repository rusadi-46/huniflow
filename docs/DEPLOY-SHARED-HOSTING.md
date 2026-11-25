# Deploy HuniFlow di Shared Hosting (cPanel)

Panduan ini untuk shared hosting berbasis **cPanel** dengan fitur **Setup Node.js App** (CloudLinux Node.js Selector / Phusion Passenger). HuniFlow adalah aplikasi Next.js dengan server (Server Actions, route handler, webhook), jadi **tidak bisa** di-upload sebagai file statis ke `public_html`.

> Detail menu cPanel berbeda antar penyedia hosting. Bagian yang bergantung pada hosting ditandai **(cek ke provider)**.

## 1. Syarat hosting

| Kebutuhan | Keterangan |
| --- | --- |
| Node.js 20+ | Next.js 16 dan React 19 butuh Node modern. Pilih versi 20 atau 22 di Node.js Selector. |
| Fitur "Setup Node.js App" | Jika tidak ada, shared hosting tidak cocok. Pakai VPS atau Vercel. |
| **PostgreSQL** | Aplikasi memakai `postgres` + Drizzle (bukan MySQL). Cek menu "PostgreSQL Databases" di cPanel. Jika hanya ada MySQL, pakai database terkelola eksternal (Neon, Supabase). |
| Cron Jobs | Untuk penagihan otomatis (`/api/cron/daily`). |
| SSL (HTTPS) | Wajib. Header HSTS dan `upgrade-insecure-requests` aktif di production. Aktifkan AutoSSL / Let's Encrypt. |
| RAM | `next build` boros memori. Jika build di server gagal (killed / out of memory), build di komputer sendiri (lihat bagian 4). |

## 2. Siapkan database

1. cPanel → **PostgreSQL Databases** → buat database dan user, beri semua privilege.
2. Susun `DATABASE_URL`:
   ```
   postgres://USER:PASSWORD@HOST:5432/NAMA_DB
   ```
   Karakter khusus di password harus di-URL-encode (`@` → `%40`, `#` → `%23`).
3. Jika migrasi akan dijalankan dari komputer lokal, aktifkan **Remote PostgreSQL** dan whitelist IP kamu **(cek ke provider)**. Cabut whitelist setelah selesai.

## 3. Environment variable

Isi di menu Setup Node.js App → *Environment variables*. Jangan commit nilai asli ke Git.

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | Ya | Koneksi PostgreSQL dari langkah 2. |
| `AUTH_SECRET` | Ya | String acak panjang untuk menandatangani sesi JWT. Buat dengan `openssl rand -base64 48`. |
| `APP_URL` | Ya | Domain publik, mis. `https://huniflow.example.com` (tanpa slash di akhir). |
| `CRON_SECRET` | Ya | String acak; dipakai sebagai Bearer token untuk endpoint cron. |
| `ALLOW_SIMULATED_PAYMENT` | Ya | Set `false` di production. |
| `FONNTE_TOKEN` | Opsional | Token WhatsApp Fonnte. Kosong = mode simulasi (pesan tidak terkirim). |
| `WA_GATEWAY_URL` | Opsional | Alamat layanan `wa-gateway` (WA Web otomatis gratis). Gateway harus jalan di VPS/PC yang menyala terus, bukan di shared hosting. Lihat `wa-gateway/README.md`. |
| `WA_GATEWAY_TOKEN` | Opsional | Token rahasia, sama persis dengan di `wa-gateway/.env`. |
| `XENDIT_SECRET_KEY` | Opsional | Kunci API Xendit. Kosong = mode simulasi. |
| `XENDIT_CALLBACK_TOKEN` | Jika pakai Xendit | Verification token callback webhook. |
| `ADMIN_EMAILS` | Opsional | Daftar email admin platform. Format ikuti `.env.example`. |
| `NEXT_PUBLIC_SUPPORT_WA` | Opsional | Nomor WA tim, mis. `62812xxxx`. |
| `NEXT_PUBLIC_LANDING_WA` | Opsional | Nomor WA di landing page. |
| `NODE_ENV` | Ya | `production`. |

> Variabel `NEXT_PUBLIC_*` ditanam saat **build**. Jika diubah, jalankan ulang `npm run build`.

## 4. Build dan upload

Ada dua jalur. **Jalur A (disarankan)** karena build memakan RAM besar.

### Jalur A: build di komputer sendiri, upload hasilnya

```bash
npm ci
npm run build
```

Siapkan paket upload berisi:

```
.next/            (hasil build)
public/
drizzle/
scripts/
package.json
package-lock.json
next.config.ts
server.js         (lihat bagian 5)
```

Kompres jadi `.zip`, upload lewat **File Manager** cPanel ke folder aplikasi (mis. `~/huniflow`, **di luar** `public_html`), lalu ekstrak. Jangan upload `node_modules` dan `.env`.

> `next.config.ts` ikut diupload karena berisi security header dan dibaca saat `next start`. Pastikan versi Node di server bisa memuat file TypeScript tersebut. Jika gagal, ganti jadi `next.config.mjs` sebelum build.

### Jalur B: build di server

Upload seluruh source (tanpa `node_modules`, `.next`, `.env`), lalu di terminal cPanel (atau SSH) masuk ke virtualenv Node dari halaman Setup Node.js App:

```bash
source /home/USER/nodevenv/huniflow/20/bin/activate
cd ~/huniflow
npm ci
npm run build
```

Jika proses terhenti (`Killed`), pakai Jalur A.

## 5. Buat Node.js App di cPanel

1. cPanel → **Setup Node.js App** → **Create Application**.
2. Isi:
   - **Node.js version**: 20 atau 22
   - **Application mode**: Production
   - **Application root**: `huniflow`
   - **Application URL**: domain atau subdomain tujuan
   - **Application startup file**: `server.js`
3. Tambahkan environment variable dari bagian 3.
4. Buat `server.js` di application root. Passenger menjalankan file ini dan menentukan port sendiri:

   ```js
   // server.js
   const { createServer } = require("http");
   const next = require("next");

   const app = next({ dev: false, hostname: "0.0.0.0", port: Number(process.env.PORT) || 3000 });
   const handle = app.getRequestHandler();

   app.prepare().then(() => {
     createServer((req, res) => handle(req, res)).listen(process.env.PORT || 3000);
   });
   ```

5. Klik **Run NPM Install** (Jalur A: ini memasang dependency production dari `package.json`).
6. Klik **Restart**.

## 6. Migrasi database

`drizzle-kit` adalah devDependency, jadi paling mudah dijalankan dari **komputer lokal** terhadap database production:

```bash
# PowerShell / bash: set DATABASE_URL production hanya untuk sesi ini
DATABASE_URL="postgres://USER:PASSWORD@HOST:5432/NAMA_DB" npm run db:migrate
```

Lima migrasi yang ada: `drizzle/0000_init.sql` sampai `0004_broad_queen_noir.sql`.

Buat akun admin pertama:

```bash
DATABASE_URL="..." npm run admin:create
```

> Jangan jalankan `npm run seed:demo` di production. Itu data contoh.
> Backup database sebelum migrasi pada data yang sudah berisi.

## 7. Cron penagihan otomatis

`vercel.json` hanya berlaku di Vercel. Di cPanel, buat cron sendiri: **Cron Jobs** → tambah, jadwal **setiap jam**:

```
0 * * * *   curl -s -H "Authorization: Bearer ISI_CRON_SECRET" https://DOMAIN_KAMU/api/cron/daily > /dev/null
```

Tiap usaha diproses pada jam kirim pilihannya, jadi cron harus per jam. Jika hosting membatasi frekuensi cron, pakai layanan cron eksternal (mis. cron-job.org) dengan header `Authorization` yang sama.

## 8. Integrasi pihak ketiga

- **Xendit**: Settings → Callbacks → *Invoices paid* → isi `https://DOMAIN_KAMU/api/webhooks/xendit`. Salin *Verification token* ke `XENDIT_CALLBACK_TOKEN`. Mulai dari mode Test.
- **Fonnte**: hubungkan nomor WA khusus bisnis, isi `FONNTE_TOKEN`.

## 9. Checklist setelah deploy

- [ ] `https://DOMAIN_KAMU` terbuka, HTTPS valid, tanpa error mixed content
- [ ] Daftar/masuk berhasil (membuktikan koneksi DB dan `AUTH_SECRET`)
- [ ] Header keamanan terpasang: `curl -I https://DOMAIN_KAMU` menampilkan `Strict-Transport-Security` dan `Content-Security-Policy`
- [ ] Endpoint cron menolak tanpa token (401/403) dan sukses dengan token
- [ ] Tombol "Simulasi bayar" **tidak** muncul (`ALLOW_SIMULATED_PAYMENT=false`)
- [ ] Webhook Xendit menerima callback uji
- [ ] `.env` tidak bisa diakses lewat browser (application root di luar `public_html`)

## 10. Update versi berikutnya

1. Build ulang di lokal (`npm run build`).
2. Jika ada migrasi baru: `npm run db:migrate` ke database production (setelah backup).
3. Upload ulang `.next/`, `public/`, `drizzle/`, `package.json`, `package-lock.json` (timpa).
4. Jika dependency berubah: **Run NPM Install**.
5. **Restart** aplikasi di Setup Node.js App.

## 11. Troubleshooting

| Gejala | Penyebab umum | Solusi |
| --- | --- | --- |
| 503 / "Application failed to start" | `server.js` salah, atau `.next` belum ada | Cek log Passenger (`stderr.log` di application root), pastikan build sudah diupload |
| `ECONNREFUSED` / `password authentication failed` | `DATABASE_URL` salah, host bukan `localhost` | Cek host/port dari cPanel, URL-encode password |
| Login berhasil lalu langsung keluar | `APP_URL` atau HTTPS salah, `AUTH_SECRET` berubah | Pastikan `APP_URL` memakai `https://` dan `AUTH_SECRET` tetap |
| Build `Killed` | RAM terbatas | Pakai Jalur A |
| Perubahan env tidak terbaca | App belum di-restart, atau `NEXT_PUBLIC_*` belum di-build ulang | Restart; build ulang untuk `NEXT_PUBLIC_*` |
| Webhook Xendit gagal | Token tidak cocok, atau URL diblokir WAF hosting | Cocokkan `XENDIT_CALLBACK_TOKEN`; whitelist endpoint `/api/webhooks/xendit` |

## Alternatif

Jika shared hosting tidak punya Node.js App atau PostgreSQL, README sudah punya jalur **Vercel + Neon/Supabase** yang lebih sederhana. VPS dengan PM2 + Nginx juga lebih fleksibel.
