-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY,
  actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  action TEXT NOT NULL CHECK (
    action IN (
      'verify',
      'reject',
      'unverify',
      'block',
      'unblock',
      'role_grant',
      'role_revoke'
    )
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- migration: 002-index-target-created
CREATE INDEX IF NOT EXISTS audit_logs_target_created_at_idx
  ON audit_logs (target_telegram_id, created_at);

-- migration: 003-add-delete-request-action
ALTER TABLE audit_logs RENAME TO audit_logs_before_delete_request;
DROP INDEX IF EXISTS audit_logs_target_created_at_idx;

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY,
  actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  action TEXT NOT NULL CHECK (
    action IN (
      'verify',
      'reject',
      'unverify',
      'block',
      'unblock',
      'delete_request',
      'role_grant',
      'role_revoke'
    )
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO audit_logs (id, actor_telegram_id, target_telegram_id, action, created_at)
SELECT id, actor_telegram_id, target_telegram_id, action, created_at
FROM audit_logs_before_delete_request;

DROP TABLE audit_logs_before_delete_request;

CREATE INDEX audit_logs_target_created_at_idx
  ON audit_logs (target_telegram_id, created_at);
