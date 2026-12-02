# Ngewed Inbox

Inbox email pribadi untuk **domain kamu sendiri**, gratis, tanpa server. Semua email ke
`apa-saja@domainkamu.com` masuk ke satu halaman web yang dilindungi password.

Cocok untuk: daftar akun dengan alamat sekali pakai (`netflix@domainkamu.com`, `toko1@domainkamu.com`),
menerima kode OTP, atau memisahkan email promo dari Gmail utama.

Jalan di **Cloudflare Workers + D1 + Email Routing**, semuanya masuk paket gratis Cloudflare.

## Fitur

- Terima email ke alamat apa pun di domain kamu (catch-all), atau **hanya alamat yang kamu daftarkan**
  (alamat lain ditolak sebelum masuk, jadi spam berkurang).
- `nama+tag@domain` otomatis ikut alamat `nama@domain`.
- Kode OTP di email terdeteksi dan bisa disalin sekali klik.
- Cari, filter per alamat, tandai dibaca, hapus. Mode terang/gelap. Bisa dibuka dari HP.
- Email lebih tua dari 30 hari dihapus otomatis (bisa diatur).
- Keamanan: login password, kunci otomatis setelah 5 kali salah, proteksi CSRF, CSP. Lihat [SECURITY.md](SECURITY.md).
- API dengan API key untuk otomasi (opsional).

---

## Sebelum mulai: yang kamu butuhkan

| Kebutuhan | Kenapa | Cara cek |
|---|---|---|
| **Akun Cloudflare** (gratis) | Tempat aplikasi berjalan | Daftar di <https://dash.cloudflare.com/sign-up> |
| **Domain yang sudah aktif di Cloudflare** | Email Routing hanya bisa untuk domain yang nameserver-nya di Cloudflare | Di dashboard Cloudflare, domain kamu berstatus **Active** |
| **Node.js versi LTS terbaru** (minimal 20) | Untuk menjalankan `wrangler` (alat resmi Cloudflare) | Ketik `node -v` di Terminal. Belum ada? Unduh versi **LTS** di <https://nodejs.org> |
| **Git** | Untuk mengunduh kode ini | Ketik `git --version`. Belum ada? <https://git-scm.com/downloads> |

> **Belum punya domain?** Beli di registrar mana pun (atau langsung di Cloudflare Registrar), lalu
> tambahkan ke Cloudflare dan ganti nameserver sesuai petunjuk Cloudflare. Tunggu sampai status **Active**.

> **Penting:** kalau domain kamu sudah dipakai untuk email lain (Google Workspace, Zoho, dll.),
> mengaktifkan Email Routing akan **mengganti record MX** dan email lama berhenti masuk ke sana.
> Pakai domain/subdomain yang belum dipakai untuk email.

**Biaya:** Rp0 untuk pemakaian pribadi. Paket gratis Cloudflare mencakup Workers (100.000 request/hari),
D1 (500 MB per database, cukup untuk puluhan ribu email), dan Email Routing.
Email di atas 25 MB tidak bisa diterima (batas Cloudflare).

---

## Instalasi

Pilih **satu** jalur.

### Jalur A — dibantu AI agent (paling mudah untuk pemula)

Kamu butuh salah satu AI agent yang bisa menjalankan perintah di komputer, misalnya
**Claude Code**, **Cursor**, atau **Codex**.

1. Buka Terminal, lalu unduh kode ini:

   ```bash
   git clone https://github.com/Gebang-Studio/Gebang-Inbox.git
   cd Gebang-Inbox
   ```

2. Jalankan AI agent kamu di folder itu (contoh Claude Code: ketik `claude`).
3. Salin-tempel prompt ini ke agent:

   ```text
   Tolong pasang Inbox Gebang ke akun Cloudflare saya. Ikuti AGENTS.md di repo ini langkah demi langkah.
   Jelaskan tiap langkah dengan bahasa sederhana, tanyakan data yang kamu butuhkan (domain, alamat utama),
   minta izin saya sebelum membuat resource atau deploy, dan JANGAN pernah menulis password saya ke file.
   Kalau ada error, baca bagian Troubleshooting di README.md dulu.
   ```

4. Ikuti pertanyaan agent. Tiga hal yang tetap kamu lakukan sendiri:
   - Klik **Allow** di browser saat `wrangler login`.
   - Mengetik password saat diminta `wrangler secret put` (agent tidak boleh melihatnya).
   - Mengaktifkan Email Routing di dashboard Cloudflare (agent akan memandu).

### Jalur B — manual, langkah demi langkah

Semua perintah diketik di Terminal (macOS/Linux) atau PowerShell (Windows), **di dalam folder proyek**.

#### 1. Unduh kode & pasang dependensi

```bash
git clone https://github.com/Gebang-Studio/Gebang-Inbox.git
cd Gebang-Inbox
npm ci
```

#### 2. Login ke Cloudflare

```bash
npx wrangler login
```

Browser akan terbuka. Klik **Allow**. Kembali ke Terminal setelah muncul "Successfully logged in".

#### 3. Buat file konfigurasi kamu

```bash
cp wrangler.example.toml wrangler.toml
```

(Windows PowerShell: `Copy-Item wrangler.example.toml wrangler.toml`)

Buka `wrangler.toml` dengan editor teks, lalu ganti baris bertanda `GANTI`:

```toml
MAIL_DOMAIN = "domainkamu.com"           # domain penerima email, tanpa @
MAIN_ADDRESS = "utama@domainkamu.com"    # alamat utama kamu
```

`wrangler.toml` tidak akan ikut ter-upload ke GitHub (sudah ada di `.gitignore`).

#### 4. Buat database

```bash
npx wrangler d1 create gebang-inbox-db
```

Output-nya berisi baris seperti `database_id = "xxxxxxxx-xxxx-..."`. Salin nilai itu ke
`database_id` di `wrangler.toml`. Kalau wrangler bertanya apakah mau menambahkan konfigurasi
otomatis, jawab **No** (binding `DB` sudah disiapkan di file).

Cek lagi: `database_id` di `wrangler.toml` sudah terisi (bukan `0000...`)? Kalau sudah, buat tabel-tabelnya:

```bash
npx wrangler d1 migrations apply gebang-inbox-db --remote
```

Jawab **Yes** saat ditanya.

#### 5. Upload aplikasi

```bash
npx wrangler deploy
```

Kalau ini Worker pertama di akun kamu, wrangler mungkin meminta kamu memilih nama subdomain
`workers.dev`. Ketik nama bebas (mis. nama kamu) lalu Enter.

Di akhir output ada alamat seperti `https://gebang-inbox.<akun-kamu>.workers.dev`. Simpan alamat ini,
itu halaman inbox kamu.

#### 6. Pasang password

```bash
npx wrangler secret put INBOX_PASSWORD
```

Ketik password (minimal 16 karakter) lalu Enter. Ketikan memang tidak terlihat. Password bisa
diganti nanti dari menu **Pengaturan** di dalam aplikasi.

Opsional, untuk akses API/otomasi:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"   # buat kunci acak
npx wrangler secret put INBOX_API_KEY                                       # tempel kunci tadi
```

#### 7. Sambungkan email ke aplikasi (Email Routing)

Di <https://dash.cloudflare.com>:

1. Buka Email Routing. Letak menunya tergantung versi dashboard:
   - pilih domain kamu → **Email** → **Email Routing**, atau
   - di menu kiri: **Compute** → **Email Service** → **Email Routing** → **Onboard Domain** → pilih domain.
2. Ikuti tombol aktivasi (**Enable / Add records and enable**).
   Cloudflare menambahkan record MX, SPF, dan DKIM sendiri. Tunggu sampai statusnya hijau.
3. Buka tab **Routing rules** → bagian **Catch-all address** → **Edit**.
4. Action: **Send to a Worker**. Destination: pilih Worker kamu (mis. `gebang-inbox`). **Save**.
5. Pastikan Catch-all berstatus **Active/Enabled**.

   Tidak menemukan Catch-all? Buat aturan biasa: **Create routing rule** → isi alamat
   (mis. `utama@domainkamu.com`) → Action **Send to a Worker** → pilih Worker → **Save**.
   Dengan cara ini hanya alamat yang kamu buat aturannya yang diteruskan.

#### 8. Tes

1. Buka alamat dari langkah 5, login dengan password dari langkah 6.
2. Dari Gmail, kirim email ke `MAIN_ADDRESS` kamu.
3. Tunggu 10–30 detik, klik tombol refresh. Email muncul. Selesai.

#### (Opsional) Buka inbox di subdomain sendiri

Di `wrangler.toml`, hapus tanda `#` di baris `routes` dan ganti domainnya, misalnya
`mail.domainkamu.com`, lalu jalankan `npx wrangler deploy` lagi. Cloudflare membuat DNS dan
sertifikat HTTPS-nya otomatis.

---

## Mode "hanya alamat terdaftar"

Default-nya semua alamat di domain kamu diterima. Di **Pengaturan**, kamu bisa menyalakan mode
**hanya alamat terdaftar**: email ke alamat yang tidak ada di daftar ditolak langsung (tidak masuk
database). `MAIN_ADDRESS` selalu diterima.

> Kalau `MAIL_DOMAIN` di `wrangler.toml` salah, mode ini akan menolak **semua** email.

## Update ke versi terbaru

```bash
git pull
npm ci
npx wrangler d1 migrations apply gebang-inbox-db --remote
npx wrangler deploy
```

Data email dan password kamu tidak hilang.

## Uninstall

1. Dashboard Cloudflare → domain → **Email Routing** → matikan Catch-all (atau Disable Email Routing).
2. `npx wrangler delete` (hapus Worker).
3. `npx wrangler d1 delete gebang-inbox-db` (hapus database **beserta semua email**, tidak bisa dibatalkan).

---

## Troubleshooting

| Gejala | Penyebab & solusi |
|---|---|
| `node: command not found` / `npx: command not found` | Node.js belum terpasang. Pasang versi LTS dari <https://nodejs.org>, lalu **tutup dan buka lagi** Terminal. |
| `npm ci` gagal: "can only install with an existing package-lock.json" atau `ENOENT ... package.json` | Kamu tidak berada di folder proyek. Jalankan `cd Gebang-Inbox` dulu. |
| Windows: "running scripts is disabled on this system" | PowerShell memblokir `npm`/`npx`. Jalankan sekali: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (jawab Y), lalu ulangi perintahnya. |
| `wrangler login` tidak membuka browser | Salin URL yang tercetak di Terminal ke browser secara manual. |
| Halaman menampilkan **"Inbox belum siap"** | `INBOX_PASSWORD` belum dipasang. Ulangi langkah 6. |
| `no such table: emails` / error 500 setelah login | Migrasi belum dijalankan ke database online. Ulangi `npx wrangler d1 migrations apply gebang-inbox-db --remote` (wajib pakai `--remote`). |
| Deploy gagal soal `database_id` | `database_id` di `wrangler.toml` masih `0000...`. Isi dari output langkah 4. Lupa? `npx wrangler d1 list`. |
| Email tidak masuk sama sekali | Cek: (1) Email Routing aktif dan record DNS berstatus hijau, (2) Catch-all = **Send to a Worker** ke Worker yang benar, (3) `MAIL_DOMAIN` benar, (4) log: `npx wrangler tail` lalu kirim email tes. |
| Pengirim dapat balasan "Alamat tujuan tidak dikenal" | Mode "hanya alamat terdaftar" aktif dan alamat itu belum didaftarkan. Tambahkan di **Pengaturan**. |
| "Terlalu banyak percobaan gagal" | Proteksi brute force. Tunggu 15 menit. |
| Lupa password | Jalankan lagi `npx wrangler secret put INBOX_PASSWORD`. Kalau password sudah pernah diganti dari aplikasi, hapus hash-nya dulu: `npx wrangler d1 execute gebang-inbox-db --remote --command "DELETE FROM settings WHERE key IN ('pw_hash','pw_salt','pw_iter')"`. |

Masih buntu? Buka [Issue](https://github.com/Gebang-Studio/Gebang-Inbox/issues) dan sertakan pesan
error lengkap. **Jangan** tempel password, API key, atau isi `wrangler.toml` kamu.

---

## Untuk developer

```bash
npm test                         # 52 tes keamanan (Vitest + Miniflare), tanpa akun Cloudflare
npx wrangler deploy --dry-run    # cek bundle tanpa upload
test/attack.sh https://url-worker-kamu   # uji black-box ke Worker yang sudah jalan (tanpa login = aman)
```

API (login via cookie, atau header `Authorization: Bearer <INBOX_API_KEY>`):

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/emails?q=&to=&unread=1&offset=` | Daftar email |
| GET | `/api/emails/:id` | Detail email |
| POST | `/api/emails/:id/read` | Tandai dibaca (`{"read": false}` untuk belum dibaca) |
| DELETE | `/api/emails/:id` | Hapus email |
| GET | `/api/poll` | Cek email baru |
| GET | `/api/addresses` | Daftar alamat yang pernah menerima email |

Struktur: `src/worker.js` (Worker + UI), `migrations/` (skema D1), `test/` (tes),
`wrangler.example.toml` (template konfigurasi).

## Lisensi

[MIT](LICENSE) © Gebang Studio
