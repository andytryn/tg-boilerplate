-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL
);

-- migration: 002-seed-default-roles
INSERT OR IGNORE INTO roles (name, description) VALUES
  ('super_admin', 'Full access to account administration and bot controls');

-- migration: 003-rename-moderator-to-reviewer
UPDATE roles
SET name = 'reviewer', description = 'Review and verify account requests'
WHERE name = 'moderator';

-- migration: 004-remove-default-reviewer-role
DELETE FROM roles WHERE name IN ('moderator', 'reviewer');

-- migration: 005-seed-default-users-role
INSERT OR IGNORE INTO roles (name, description)
VALUES ('users', 'Default role for registered user accounts');

-- migration: 006-protect-default-users-role
CREATE TRIGGER IF NOT EXISTS protect_users_role_delete
BEFORE DELETE ON roles
WHEN OLD.name = 'users'
BEGIN
  SELECT RAISE(ABORT, 'The users role cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS protect_users_role_name
BEFORE UPDATE OF name ON roles
WHEN OLD.name = 'users'
BEGIN
  SELECT RAISE(ABORT, 'The users role cannot be renamed.');
END;

-- migration: 007-protect-default-users-role-metadata
DROP TRIGGER IF EXISTS protect_users_role_name;

CREATE TRIGGER IF NOT EXISTS protect_users_role_update
BEFORE UPDATE ON roles
WHEN OLD.name = 'users'
BEGIN
  SELECT RAISE(ABORT, 'The users role cannot be changed.');
END;
