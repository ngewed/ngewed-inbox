-- Daftar alamat yang boleh menerima email (dipakai saat mode "hanya alamat terdaftar" aktif).
CREATE TABLE IF NOT EXISTS addresses (
  addr TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
