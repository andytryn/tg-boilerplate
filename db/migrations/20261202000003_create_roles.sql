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
