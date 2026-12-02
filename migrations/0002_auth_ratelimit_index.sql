-- Password hash, kunci sesi, versi sesi.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- Penghitung percobaan gagal (login, ganti password, API key).
CREATE TABLE IF NOT EXISTS ratelimit (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
-- Urutan list (created_at DESC, id DESC) tertutup index, jadi LIMIT 50 membaca 50 baris, bukan 2x semua.
CREATE INDEX IF NOT EXISTS idx_emails_created_id ON emails (created_at DESC, id DESC);
-- Sudah tercakup index di atas; membuangnya menghemat tulis per email masuk.
DROP INDEX IF EXISTS idx_emails_created;
