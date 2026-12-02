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
