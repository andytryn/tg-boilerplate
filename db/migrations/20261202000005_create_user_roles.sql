-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS user_roles (
  telegram_id INTEGER NOT NULL REFERENCES users (telegram_id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  PRIMARY KEY (telegram_id, role_id)
);

-- migration: 002-assign-default-users-role
INSERT OR IGNORE INTO user_roles (telegram_id, role_id)
SELECT users.telegram_id, roles.id
FROM users CROSS JOIN roles
WHERE roles.name = 'users'
  AND NOT EXISTS (
    SELECT 1
    FROM user_roles AS assigned
    JOIN roles AS assigned_role ON assigned_role.id = assigned.role_id
    WHERE assigned.telegram_id = users.telegram_id
      AND assigned_role.name = 'super_admin'
  );

-- migration: 003-enforce-one-active-role-per-user
DELETE FROM user_roles
WHERE role_id <> (SELECT id FROM roles WHERE name = 'super_admin')
  AND telegram_id IN (
    SELECT user_roles.telegram_id
    FROM user_roles
    JOIN roles ON roles.id = user_roles.role_id
    WHERE roles.name = 'super_admin'
  );

DELETE FROM user_roles
WHERE role_id = (SELECT id FROM roles WHERE name = 'users')
  AND EXISTS (
    SELECT 1 FROM user_roles AS assigned
    JOIN roles AS assigned_role ON assigned_role.id = assigned.role_id
    WHERE assigned.telegram_id = user_roles.telegram_id
      AND assigned_role.name NOT IN ('users', 'super_admin')
  );

DELETE FROM user_roles
WHERE role_id <> (SELECT id FROM roles WHERE name = 'super_admin')
  AND EXISTS (
    SELECT 1 FROM user_roles AS earlier
    WHERE earlier.telegram_id = user_roles.telegram_id
      AND earlier.role_id < user_roles.role_id
  );

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_one_role_per_user_idx
  ON user_roles (telegram_id);
