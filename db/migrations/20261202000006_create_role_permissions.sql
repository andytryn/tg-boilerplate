-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INTEGER NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- migration: 002-seed-default-role-permissions
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'super_admin';

-- migration: 003-seed-reviewer-role-permissions
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'reviewer'
  AND permissions.name IN (
    'verification:read',
    'verification:verify',
    'verification:reject'
  );

-- migration: 004-remove-default-reviewer-role-permissions
DELETE FROM role_permissions
WHERE role_id IN (SELECT id FROM roles WHERE name IN ('moderator', 'reviewer'));

-- migration: 005-protect-users-role-permissions
DELETE FROM role_permissions
WHERE role_id IN (SELECT id FROM roles WHERE name = 'users');

-- migration: 006-grant-super-admin-menu-permissions
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'super_admin'
  AND permissions.name IN (
    'settings:timezone',
    'settings:language',
    'admin:panel',
    'admin:users',
    'admin:roles',
    'admin:permissions',
    'bot:restart',
    'bot:shutdown'
  );

-- migration: 007-grant-super-admin-bot-menu-permission
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'super_admin'
  AND permissions.name = 'admin:bot';

-- migration: 008-grant-super-admin-all-permissions
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'super_admin';

CREATE TRIGGER IF NOT EXISTS grant_new_permissions_to_super_admin
AFTER INSERT ON permissions
BEGIN
  INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
  SELECT roles.id, NEW.id FROM roles WHERE roles.name = 'super_admin';
END;

CREATE TRIGGER IF NOT EXISTS protect_users_role_permissions_insert
BEFORE INSERT ON role_permissions
WHEN (SELECT name FROM roles WHERE id = NEW.role_id) = 'users'
BEGIN
  SELECT RAISE(ABORT, 'The users role cannot receive permissions.');
END;

CREATE TRIGGER IF NOT EXISTS protect_users_role_permissions_update
BEFORE UPDATE ON role_permissions
WHEN (SELECT name FROM roles WHERE id = NEW.role_id) = 'users'
BEGIN
  SELECT RAISE(ABORT, 'The users role cannot receive permissions.');
END;

-- migration: 009-grant-users-settings-access
DROP TRIGGER IF EXISTS protect_users_role_permissions_insert;
DROP TRIGGER IF EXISTS protect_users_role_permissions_update;

CREATE TRIGGER protect_users_role_permissions_insert
BEFORE INSERT ON role_permissions
WHEN (SELECT name FROM roles WHERE id = NEW.role_id) = 'users'
  AND (SELECT name FROM permissions WHERE id = NEW.permission_id) NOT IN (
    'settings:panel', 'settings:timezone', 'settings:language'
  )
BEGIN
  SELECT RAISE(ABORT, 'The users role cannot receive this permission.');
END;

CREATE TRIGGER protect_users_role_permissions_update
BEFORE UPDATE ON role_permissions
WHEN (SELECT name FROM roles WHERE id = NEW.role_id) = 'users'
BEGIN
  SELECT RAISE(ABORT, 'The users role permissions cannot be changed.');
END;

CREATE TRIGGER IF NOT EXISTS protect_users_role_permissions_delete
BEFORE DELETE ON role_permissions
WHEN (SELECT name FROM roles WHERE id = OLD.role_id) = 'users'
BEGIN
  SELECT RAISE(ABORT, 'The users role permissions cannot be changed.');
END;

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'users'
  AND permissions.name IN ('settings:panel', 'settings:timezone', 'settings:language');

-- migration: 010-grant-super-admin-independent-screen-permissions
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles CROSS JOIN permissions
WHERE roles.name = 'super_admin'
  AND permissions.name IN (
    'admin:users:active',
    'admin:users:pending',
    'admin:users:rejected',
    'admin:users:blocked',
    'admin:users:detail',
    'admin:users:role-assignment',
    'admin:roles:detail',
    'admin:roles:input',
    'admin:permissions:detail',
    'admin:permissions:input'
  );
