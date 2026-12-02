-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS role_audit_logs (
  id INTEGER PRIMARY KEY,
  actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  action TEXT NOT NULL CHECK (action IN ('role_grant', 'role_revoke')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- migration: 002-index-target-created
CREATE INDEX IF NOT EXISTS role_audit_logs_target_created_at_idx
  ON role_audit_logs (target_telegram_id, created_at);

-- migration: 003-add-role-name
ALTER TABLE role_audit_logs ADD COLUMN role_name TEXT NOT NULL DEFAULT '';
