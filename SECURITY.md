# Keamanan

## Melaporkan celah keamanan

Jangan buka Issue publik untuk celah keamanan. Pakai **Security → Report a vulnerability**
di halaman repo GitHub ini (private vulnerability reporting). Sertakan langkah reproduksi
dan dampaknya. Kami usahakan membalas dalam 7 hari.

## Yang sudah dilindungi

- Semua `/api/*` wajib login (cookie sesi `__Host-`, `HttpOnly`, `Secure`) atau API key.
- Password disimpan sebagai hash PBKDF2 di D1 setelah diganti dari dalam aplikasi.
- Brute force: 5 kali salah → dikunci 15 menit (per IP dan per kunci).
- Permintaan tulis lintas situs (CSRF) ditolak; CSP dengan nonce, `X-Frame-Options: DENY`.
- Mode "hanya alamat terdaftar" menolak email ke alamat acak saat sesi SMTP.
- Tes otomatis: `npm test` (tes unit keamanan) dan `test/attack.sh <URL>` (uji black-box ke Worker yang sudah jalan).

## Tanggung jawab kamu sebagai pemasang

- Pakai password panjang (minimal 16 karakter) untuk `INBOX_PASSWORD`.
- Simpan secret hanya lewat `npx wrangler secret put`, **jangan** di `wrangler.toml` atau di kode.
- Jangan commit `wrangler.toml`, `.dev.vars`, atau folder `.wrangler/` (sudah ada di `.gitignore`).
- Kalau `INBOX_API_KEY` bocor, ganti dengan `npx wrangler secret put INBOX_API_KEY`.
