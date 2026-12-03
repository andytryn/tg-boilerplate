import assert from "node:assert/strict";
import { resolve } from "node:path";
import { it } from "node:test";
import Database from "better-sqlite3";
import { applyMigrations } from "./migration-runner.js";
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
  const permission = roles.createPermission("content:edit", "Edit content");
  assert.equal(
    roles.findRoleById(1)?.permissions.includes(permission.name),
    true,
    "new permissions should be granted to super_admin",
  );
  roles.setRolePermissionById(role.id, permission.id, true);
  assert.equal(roles.findRoleById(role.id)?.permissions.includes(permission.name), true);

  roles.setUserRole(200, role.id, true);
  assert.deepEqual(roles.listUserRoles(200), [2, role.id]);
  assert.equal(roles.countRoleAssignments(role.id), 1);
  assert.equal(roles.countRoleMembers(role.id), 1);
  assert.throws(() => roles.setUserRole(300, role.id, true), /verified accounts/i);

  assert.throws(() => roles.deleteRole(1), /super_admin role cannot be deleted/i);
  assert.throws(() => roles.updateRole(2, "members", "Changed"), /users role cannot be renamed/i);
  assert.throws(() => roles.setRolePermissionById(2, permission.id, true), /users role/i);
  assert.throws(() => roles.deleteRole(role.id), /remove this role from all users/i);

  roles.setUserRole(200, role.id, false);
  assert.equal(roles.deleteRole(role.id), true);
  assert.equal(roles.deletePermission(permission.id), true);
  database.close();
});
