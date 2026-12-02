-- migration: 001-create-table
CREATE TABLE IF NOT EXISTS user_roles (
  telegram_id INTEGER NOT NULL REFERENCES users (telegram_id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  PRIMARY KEY (telegram_id, role_id)
);
