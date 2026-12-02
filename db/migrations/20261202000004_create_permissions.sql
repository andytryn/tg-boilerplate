-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS permissions (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL
);

-- migration: 002-seed-default-permissions
INSERT OR IGNORE INTO permissions (name, description) VALUES
  ('verification:read', 'View the administrator panel and account requests'),
  ('verification:verify', 'Approve or revoke account verification'),
  ('verification:reject', 'Reject account verification requests'),
  ('users:block', 'Block user accounts'),
  ('roles:manage', 'Manage administrative roles');

-- migration: 003-seed-feature-menu-permissions
INSERT OR IGNORE INTO permissions (name, description) VALUES
  ('settings:timezone', 'Open and update the time-zone menu'),
  ('settings:language', 'Open and update the language menu'),
  ('admin:panel', 'Open the administrator panel'),
  ('admin:users', 'Open the user administration menu'),
  ('admin:roles', 'Open role management'),
  ('admin:permissions', 'Open permission management'),
  ('bot:restart', 'Restart the bot process'),
  ('bot:shutdown', 'Shut down the bot process');

-- migration: 004-seed-bot-settings-menu-permission
INSERT OR IGNORE INTO permissions (name, description) VALUES
  ('admin:bot', 'Open bot controls'),
  ('settings:panel', 'Open the Settings menu');
