-- migrate:up

-- Migration bookkeeping
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Accounts and verification requests
CREATE TABLE IF NOT EXISTS users (
  telegram_id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'rejected', 'blocked')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS verification_requests (
  id INTEGER PRIMARY KEY,
  telegram_id INTEGER NOT NULL REFERENCES users (telegram_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'rejected', 'blocked')),
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reviewed_at TEXT
);

-- Roles and permissions
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_roles (
  telegram_id INTEGER NOT NULL REFERENCES users (telegram_id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  PRIMARY KEY (telegram_id, role_id)
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INTEGER NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- User preferences
CREATE TABLE IF NOT EXISTS user_settings (
  telegram_id INTEGER NOT NULL REFERENCES users (telegram_id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (telegram_id, key)
);

-- Moderation and role audit history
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
      'delete_request',
      'role_grant',
      'role_revoke'
    )
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS role_audit_logs (
  id INTEGER PRIMARY KEY,
  actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
  action TEXT NOT NULL CHECK (action IN ('role_grant', 'role_revoke')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Query indexes
CREATE INDEX IF NOT EXISTS users_status_created_at_idx
  ON users (status, created_at);

CREATE INDEX IF NOT EXISTS verification_requests_status_requested_at_idx
  ON verification_requests (status, requested_at);

CREATE UNIQUE INDEX IF NOT EXISTS verification_requests_one_pending_user_idx
  ON verification_requests (telegram_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS audit_logs_target_created_at_idx
  ON audit_logs (target_telegram_id, created_at);

CREATE INDEX IF NOT EXISTS role_audit_logs_target_created_at_idx
  ON role_audit_logs (target_telegram_id, created_at);

-- Default roles
INSERT INTO roles (name, description) VALUES
  ('super_admin', 'Full access to account administration and bot controls'),
  ('moderator', 'Review and verify account requests');

-- Available permissions
INSERT INTO permissions (name, description) VALUES
  ('verification:read', 'View the administrator panel and account requests'),
  ('verification:verify', 'Approve or revoke account verification'),
  ('verification:reject', 'Reject account verification requests'),
  ('users:block', 'Block user accounts'),
  ('roles:manage', 'Manage administrative roles');

-- The super administrator receives every permission.
INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'super_admin';

-- Moderators can review, approve, and reject verification requests by default.
INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'moderator'
  AND permissions.name IN (
    'verification:read',
    'verification:verify',
    'verification:reject'
  );

-- migrate:down

DROP TABLE IF EXISTS role_audit_logs;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS user_settings;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS user_roles;
DROP TABLE IF EXISTS permissions;
DROP TABLE IF EXISTS roles;
DROP TABLE IF EXISTS verification_requests;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS schema_migrations;
