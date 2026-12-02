-- Skema produksi per 2026-11-30 (diambil dari sqlite_master). No-op di D1 live.
CREATE TABLE IF NOT EXISTS emails (
  id TEXT PRIMARY KEY,
  from_addr TEXT NOT NULL,
  to_addr TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '(tanpa subjek)',
  date_text TEXT,
  snippet TEXT NOT NULL DEFAULT '',
  text_body TEXT NOT NULL DEFAULT '',
  html_body TEXT NOT NULL DEFAULT '',
  attachments TEXT NOT NULL DEFAULT '[]',
  is_read INTEGER NOT NULL DEFAULT 0,
  raw_size INTEGER NOT NULL DEFAULT 0,
  truncated INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_emails_to_created ON emails (to_addr, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emails_created ON emails (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emails_unread ON emails (is_read, created_at DESC);
