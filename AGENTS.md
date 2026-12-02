# Instruksi untuk AI agent (Claude Code, Cursor, Codex, dll.)

Kamu membantu seorang **pemula** memasang Inbox Gebang ke akun Cloudflare miliknya.
Jelaskan setiap langkah dengan bahasa sederhana sebelum menjalankannya.

## Aturan wajib

1. **Jangan pernah** menulis password, API key, atau token ke file yang ter-commit, ke chat log,
   atau ke argumen perintah. Secret hanya diisi lewat `npx wrangler secret put NAMA`
   (pengguna mengetik sendiri di prompt interaktif).
2. **Jangan** commit atau push `wrangler.toml`, `.dev.vars`, `.wrangler/`. Konfigurasi pribadi
   hanya ada di `wrangler.toml` lokal (salinan dari `wrangler.example.toml`).
3. Tanyakan ke pengguna sebelum: membuat resource Cloudflare, deploy, atau menghapus apa pun.
4. Jangan mengubah `src/worker.js` kecuali pengguna memintanya. Kalau diubah, jalankan `npm test`.

## Nilai yang harus ditanyakan ke pengguna

| Nilai | Contoh | Dipakai di |
|---|---|---|
| Domain penerima email (sudah ada di Cloudflare) | `domainku.com` | `MAIL_DOMAIN` di `wrangler.toml` |
| Alamat utama | `utama@domainku.com` | `MAIN_ADDRESS` di `wrangler.toml` |
| Nama Worker (opsional) | `gebang-inbox` | `name` di `wrangler.toml` |
| Subdomain untuk membuka inbox (opsional) | `mail.domainku.com` | `routes` di `wrangler.toml` |

## Urutan setup (ikuti persis)

1. Cek prasyarat: `node -v` (harus 20 atau lebih baru), `git --version`.
2. `npm ci`
3. `npx wrangler login` (browser terbuka, pengguna klik Allow).
4. `cp wrangler.example.toml wrangler.toml` (Windows PowerShell: `Copy-Item wrangler.example.toml wrangler.toml`), lalu isi nilai bertanda `GANTI` dari tabel di atas.
5. `npx wrangler d1 create gebang-inbox-db` → salin `database_id` dari output ke `wrangler.toml`.
   Kalau wrangler menawarkan menambahkan binding otomatis, jawab **No** (binding `DB` sudah ada).
6. Pastikan `database_id` di `wrangler.toml` sudah terisi, lalu `npx wrangler d1 migrations apply gebang-inbox-db --remote` (jawab Yes).
7. `npx wrangler deploy`. Di akun baru, wrangler bisa meminta nama subdomain `workers.dev`: minta pengguna memilih nama.
8. `npx wrangler secret put INBOX_PASSWORD` (pengguna mengetik password, minimal 16 karakter).
9. Opsional: `npx wrangler secret put INBOX_API_KEY` (untuk akses API/otomasi).
   Minta **pengguna sendiri** membuat kunci acak di terminalnya (jangan kamu jalankan, supaya kunci
   tidak masuk ke log chat): `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`.
10. Pandu pengguna di dashboard Cloudflare: domain → **Email** → **Email Routing** → aktifkan →
    tab **Routing rules** → **Catch-all address** → Action **Send to a Worker** → pilih Worker ini → Save.
11. Verifikasi: buka URL Worker, login, kirim email tes dari Gmail ke `MAIN_ADDRESS`, klik refresh.
12. Kalau ada yang gagal, cocokkan dengan bagian **Troubleshooting** di `README.md`.

## Perintah pengembangan

- `npm test` – tes keamanan (Vitest + Miniflare, memakai `wrangler.example.toml`, tanpa akun Cloudflare).
- `npx wrangler deploy --dry-run` – cek bundle tanpa deploy.
- `npx wrangler tail` – lihat log Worker langsung.
