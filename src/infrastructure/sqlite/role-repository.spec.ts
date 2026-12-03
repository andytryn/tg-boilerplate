import assert from "node:assert/strict";
import { resolve } from "node:path";
import { it } from "node:test";
import Database from "better-sqlite3";
import { applyMigrationFile, applyMigrations } from "./migration-runner.js";
import { SqliteRoleRepository } from "./role-repository.js";
import { SqliteUserRepository } from "./user-repository.js";

it("persists protected role catalogs and verified-user assignments through the role adapter", () => {
  const database = new Database(":memory:");
  database.pragma("foreign_keys = ON");
  applyMigrations(database, resolve("db/migrations"));
  const users = new SqliteUserRepository(database);
  const roles = new SqliteRoleRepository(database);
  users.bootstrapSuperAdmin({
    telegramId: 100,
    username: null,
    firstName: "Admin",
    lastName: null,
  });
  users.register({ telegramId: 200, username: null, firstName: "Verified", lastName: null });
  users.setStatus(200, "verified");
  users.register({ telegramId: 300, username: null, firstName: "Pending", lastName: null });

  const role = roles.createRole("content_editor", "Edit content");
  const replacementRole = roles.createRole("support_agent", "Support verified users");
  const permission = roles.createPermission("content:edit", "Edit content");
  assert.equal(
    roles.findRoleById(1)?.permissions.includes(permission.name),
    true,
    "new permissions should be granted to super_admin",
  );
  roles.setRolePermissionById(role.id, permission.id, true);
  assert.equal(roles.findRoleById(role.id)?.permissions.includes(permission.name), true);

  roles.setUserRole(200, role.id, true);
  assert.deepEqual(roles.listUserRoles(200), [role.id]);
  users.register({ telegramId: 200, username: null, firstName: "Updated", lastName: null });
  assert.deepEqual(roles.listUserRoles(200), [role.id]);
  roles.setUserRole(200, replacementRole.id, true);
  assert.deepEqual(roles.listUserRoles(200), [replacementRole.id]);
  assert.equal(roles.countRoleAssignments(role.id), 0);
  roles.setUserRole(200, role.id, true);
  assert.deepEqual(roles.listUserRoles(200), [role.id]);
  assert.equal(roles.countRoleAssignments(role.id), 1);
  assert.equal(roles.countRoleMembers(role.id), 1);
  assert.throws(() => roles.setUserRole(300, role.id, true), /verified accounts/i);

  assert.throws(() => roles.deleteRole(1), /super_admin role cannot be deleted/i);
  assert.throws(() => roles.updateRole(2, "members", "Changed"), /users role cannot be renamed/i);
  assert.throws(() => roles.setRolePermissionById(2, permission.id, true), /users role/i);
  assert.throws(() => roles.deleteRole(role.id), /remove this role from all users/i);

  roles.setUserRole(200, role.id, false);
  assert.deepEqual(roles.listUserRoles(200), [2]);
  assert.equal(roles.deleteRole(replacementRole.id), true);
  assert.equal(roles.deleteRole(role.id), true);
  assert.equal(roles.deletePermission(permission.id), true);
  database.close();
});

it("normalizes legacy assignments to one role per user while preserving super_admin", () => {
  const database = new Database(":memory:");
  database.exec(`
    CREATE TABLE schema_migrations (version TEXT PRIMARY KEY);
    CREATE TABLE users (telegram_id INTEGER PRIMARY KEY);
    CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE user_roles (
      telegram_id INTEGER NOT NULL,
      role_id INTEGER NOT NULL,
      PRIMARY KEY (telegram_id, role_id)
    );
    INSERT INTO schema_migrations (version) VALUES
      ('20261202000005_create_user_roles:001-create-table'),
      ('20261202000005_create_user_roles:002-assign-default-users-role');
    INSERT INTO users VALUES (100), (200);
    INSERT INTO roles VALUES (1, 'super_admin'), (2, 'users'), (3, 'moderator'), (4, 'support');
    INSERT INTO user_roles VALUES (100, 1), (100, 2), (200, 2), (200, 3), (200, 4);
  `);

  try {
    applyMigrationFile(database, resolve("db/migrations/20261202000005_create_user_roles.sql"));
    assert.deepEqual(
      database.prepare("SELECT telegram_id, role_id FROM user_roles ORDER BY telegram_id").all(),
      [
        { telegram_id: 100, role_id: 1 },
        { telegram_id: 200, role_id: 3 },
      ],
    );
    assert.throws(
      () => database.prepare("INSERT INTO user_roles VALUES (200, 4)").run(),
      /UNIQUE constraint failed/i,
    );
  } finally {
    database.close();
  }
});
