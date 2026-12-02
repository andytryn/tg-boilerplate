-- migrate:up

ALTER TABLE audit_logs RENAME TO audit_logs_before_delete_request;
DROP INDEX audit_logs_target_created_at_idx;

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY,
  actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  action TEXT NOT NULL CHECK (
    action IN (
      'verify', 'reject', 'unverify', 'block', 'unblock', 'delete_request', 'role_grant', 'role_revoke'
    )
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO audit_logs (id, actor_telegram_id, target_telegram_id, action, created_at)
SELECT id, actor_telegram_id, target_telegram_id, action, created_at
FROM audit_logs_before_delete_request;

DROP TABLE audit_logs_before_delete_request;

CREATE INDEX audit_logs_target_created_at_idx ON audit_logs (target_telegram_id, created_at);

-- migrate:down

ALTER TABLE audit_logs RENAME TO audit_logs_with_delete_request;
DROP INDEX audit_logs_target_created_at_idx;

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY,
  actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  action TEXT NOT NULL CHECK (
    action IN ('verify', 'reject', 'unverify', 'block', 'unblock', 'role_grant', 'role_revoke')
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO audit_logs (id, actor_telegram_id, target_telegram_id, action, created_at)
SELECT id, actor_telegram_id, target_telegram_id,
  CASE WHEN action = 'delete_request' THEN 'reject' ELSE action END,
  created_at
FROM audit_logs_with_delete_request;

DROP TABLE audit_logs_with_delete_request;

CREATE INDEX audit_logs_target_created_at_idx ON audit_logs (target_telegram_id, created_at);
