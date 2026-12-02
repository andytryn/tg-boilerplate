-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS user_settings (
  telegram_id INTEGER NOT NULL REFERENCES users (telegram_id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (telegram_id, key)
);
