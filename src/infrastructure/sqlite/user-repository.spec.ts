import assert from "node:assert/strict";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import Database from "better-sqlite3";
import { applyMigrationFile, applyMigrations } from "./migration-runner.js";
import { PERMISSIONS } from "../../domain/user.js";
import { SqliteUserRepository } from "./user-repository.js";

describe("SqliteUserRepository", () => {
  it("removes legacy administrative roles and seeds protected super_admin and users roles", () => {
    const database = new Database(":memory:");
    database.pragma("foreign_keys = ON");
    database.exec(`
      CREATE TABLE schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE TABLE users (telegram_id INTEGER PRIMARY KEY, status TEXT NOT NULL);
      CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL);
      CREATE TABLE permissions (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL);
      CREATE TABLE user_roles (
        telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
        role_id INTEGER NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
        PRIMARY KEY (telegram_id, role_id)
      );
      CREATE TABLE role_permissions (
        role_id INTEGER NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
        permission_id INTEGER NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
        PRIMARY KEY (role_id, permission_id)
      );
      INSERT INTO users VALUES (200, 'verified');
      INSERT INTO roles VALUES
        (1, 'super_admin', 'Full access'),
        (2, 'moderator', 'Review users'),
        (3, 'reviewer', 'Review users');
      INSERT INTO permissions VALUES
        (1, 'verification:read', 'View requests'),
        (2, 'verification:verify', 'Verify accounts'),
        (3, 'verification:reject', 'Reject accounts'),
        (4, 'settings:panel', 'Open settings'),
        (5, 'settings:timezone', 'Change time zone'),
        (6, 'settings:language', 'Change language');
      INSERT INTO user_roles VALUES (200, 2), (200, 3);
      INSERT INTO role_permissions VALUES (2, 1), (2, 2), (2, 3), (3, 1), (3, 2), (3, 3);
      INSERT INTO schema_migrations (version) VALUES
        ('20261202000003_create_roles:001-create-table'),
        ('20261202000003_create_roles:002-seed-default-roles'),
        ('20261202000003_create_roles:003-rename-moderator-to-reviewer');
    `);

    applyMigrationFile(database, resolve("db/migrations/20261202000003_create_roles.sql"));
    applyMigrationFile(
      database,
      resolve("db/migrations/20261202000006_create_role_permissions.sql"),
    );
    applyMigrationFile(database, resolve("db/migrations/20261202000005_create_user_roles.sql"));
    const repository = new SqliteUserRepository(database);
    assert.equal(
      repository.listRoles().some((role) => role.name === "moderator"),
      false,
    );
    assert.equal(
      repository.listRoles().some((role) => role.name === "reviewer"),
      false,
    );
    const usersRole = repository.listRoles().find((role) => role.name === "users");
    assert.ok(usersRole);
    assert.deepEqual(repository.listUserRoles(200), [usersRole.id]);
    assert.deepEqual(usersRole.permissions, [
      "settings:language",
      "settings:panel",
      "settings:timezone",
    ]);
    assert.deepEqual(
      repository.listRoles().map((role) => role.name),
      ["super_admin", "users"],
    );
    const permission = repository
      .listPermissions()
      .find((item) => item.name === "verification:read");
    const settingsPanelPermission = repository
      .listPermissions()
      .find((item) => item.name === "settings:panel");
    assert.ok(permission && settingsPanelPermission);
    assert.throws(
      () =>
        database
          .prepare("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)")
          .run(usersRole.id, permission.id),
      /users role cannot receive this permission/i,
    );
    assert.throws(
      () =>
        database
          .prepare("DELETE FROM role_permissions WHERE role_id = ? AND permission_id = ?")
          .run(usersRole.id, settingsPanelPermission.id),
      /users role permissions cannot be changed/i,
    );
    assert.throws(
      () =>
        database
          .prepare("UPDATE roles SET description = ? WHERE id = ?")
          .run("changed", usersRole.id),
      /users role cannot be changed/i,
    );
    assert.throws(
      () => database.prepare("DELETE FROM roles WHERE id = ?").run(usersRole.id),
      /users role cannot be deleted/i,
    );
    assert.equal(
      (
        database
          .prepare(
            `SELECT COUNT(*) AS count FROM role_permissions
             JOIN roles ON roles.id = role_permissions.role_id
             WHERE roles.name = 'users'`,
          )
          .get() as { count: number }
      ).count,
      3,
    );
    database.close();
  });

  it("upgrades a legacy database through the audit table's own migration file", () => {
    const database = new Database(":memory:");
    database.pragma("foreign_keys = ON");
    database.exec(`
      CREATE TABLE users (
        telegram_id INTEGER PRIMARY KEY
      );
      CREATE TABLE audit_logs (
        id INTEGER PRIMARY KEY,
        actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
        target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
        action TEXT NOT NULL CHECK (
          action IN ('verify', 'reject', 'unverify', 'block', 'unblock', 'role_grant', 'role_revoke')
        ),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE INDEX audit_logs_target_created_at_idx ON audit_logs (target_telegram_id, created_at);
      INSERT INTO users (telegram_id) VALUES (100), (200);
      INSERT INTO audit_logs (actor_telegram_id, target_telegram_id, action)
      VALUES (100, 200, 'verify');
    `);

    database.exec(`
      CREATE TABLE schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      INSERT INTO schema_migrations (version) VALUES
        ('20261202000008_create_audit_logs:001-create-table'),
        ('20261202000008_create_audit_logs:002-index-target-created');
    `);
    applyMigrationFile(database, resolve("db/migrations/20261202000008_create_audit_logs.sql"));
    database.exec(`
      CREATE TABLE role_audit_logs (
        id INTEGER PRIMARY KEY,
        actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
        target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
        action TEXT NOT NULL CHECK (action IN ('role_grant', 'role_revoke')),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE INDEX role_audit_logs_target_created_at_idx
        ON role_audit_logs (target_telegram_id, created_at);
      INSERT INTO role_audit_logs (actor_telegram_id, target_telegram_id, action)
      VALUES (100, 200, 'role_grant');
      INSERT INTO schema_migrations (version) VALUES
        ('20261202000009_create_role_audit_logs:001-create-table'),
        ('20261202000009_create_role_audit_logs:002-index-target-created');
    `);
    applyMigrationFile(
      database,
      resolve("db/migrations/20261202000009_create_role_audit_logs.sql"),
    );
    assert.equal(
      (database.prepare("SELECT role_name FROM role_audit_logs").get() as { role_name: string })
        .role_name,
      "",
    );

    database
      .prepare(
        "INSERT INTO audit_logs (actor_telegram_id, target_telegram_id, action) VALUES (?, ?, ?)",
      )
      .run(100, 200, "delete_request");
    assert.deepEqual(database.prepare("SELECT action FROM audit_logs ORDER BY id").all(), [
      { action: "verify" },
      { action: "delete_request" },
    ]);
    database.close();
  });

  it("persists dynamic roles, permissions, assignments, cascades, and named role audit entries", () => {
    const database = new Database(":memory:");
    database.pragma("foreign_keys = ON");
    applyMigrations(database, resolve("db/migrations"));
    const repository = new SqliteUserRepository(database);
    repository.bootstrapSuperAdmin({
      telegramId: 100,
      username: null,
      firstName: "Admin",
      lastName: null,
    });
    repository.register({ telegramId: 200, username: null, firstName: "User", lastName: null });
    const usersRole = repository.listRoles().find((item) => item.name === "users");
    assert.ok(usersRole);
    repository.setStatus(200, "verified");

    const role = repository.createRole("content_editor", "Edit content");
    const permission = repository.createPermission("content:edit", "Edit published content");
    const panelPermission = repository
      .listPermissions()
      .find((item) => item.name === "verification:read");
    const verifyPermission = repository
      .listPermissions()
      .find((item) => item.name === "verification:verify");
    assert.ok(panelPermission && verifyPermission);
    assert.equal(
      repository
        .listRoles()
        .find((item) => item.name === "super_admin")
        ?.permissions.includes(permission.name),
      true,
    );
    repository.setRolePermissionById(role.id, permission.id, true);
    repository.setRolePermissionById(role.id, panelPermission.id, true);
    repository.setRolePermissionById(role.id, verifyPermission.id, true);
    repository.setUserRole(200, role.id, true);
    repository.addRoleAuditEntry(100, 200, "role_grant", role.name);
    assert.equal(repository.findRoleById(role.id)?.permissions.includes(permission.name), true);
    assert.equal(
      repository
        .listRoles()
        .find((item) => item.name === "super_admin")
        ?.permissions.includes(permission.name),
      true,
    );
    assert.deepEqual(repository.listUserRoles(200), [role.id]);
    assert.equal(repository.countRoleAssignments(role.id), 1);
    assert.throws(() => repository.deleteRole(role.id), /remove this role from all users/i);
    assert.throws(
      () => repository.setRolePermissionById(role.id, panelPermission.id, false),
      /retain permission/i,
    );
    repository.setStatus(200, "pending");
    assert.doesNotThrow(() => repository.setUserRole(200, role.id, false));
    assert.deepEqual(repository.listUserRoles(200), [usersRole.id]);
    assert.doesNotThrow(() => repository.setUserRole(200, role.id, false));
    assert.deepEqual(repository.listUserRoles(200), [usersRole.id]);
    assert.equal(
      (
        database
          .prepare("SELECT role_name FROM role_audit_logs WHERE target_telegram_id = 200")
          .get() as { role_name: string }
      ).role_name,
      "content_editor",
    );

    repository.setRolePermissionById(role.id, panelPermission.id, false);
    repository.setUserRole(200, role.id, false);
    assert.throws(
      () => repository.setUserRole(200, usersRole.id, false),
      /users role cannot be removed/i,
    );
    repository.updateRole(role.id, "editor_team", "Updated role");
    repository.updatePermission(permission.id, "content:publish", "Publish content");
    assert.equal(repository.findPermissionById(permission.id)?.name, "content:publish");
    assert.equal(repository.deletePermission(permission.id), true);
    const futurePermission = repository.createPermission("future:menu", "Open a future menu");
    assert.equal(
      repository
        .listRoles()
        .find((item) => item.name === "super_admin")
        ?.permissions.includes(futurePermission.name),
      true,
    );
    assert.equal(repository.deletePermission(futurePermission.id), true);
    assert.equal(repository.deleteRole(role.id), true);
    assert.equal(repository.findRoleById(role.id), null);
    database.close();
  });

  it("applies the initial schema and persists registration, permissions, settings, and audit", () => {
    const database = new Database(":memory:");
    database.pragma("foreign_keys = ON");
    applyMigrations(database, resolve("db/migrations"));
    const appliedMigrations = (
      database.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get() as { count: number }
    ).count;
    applyMigrations(database, resolve("db/migrations"));
    assert.equal(
      (
        database.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get() as {
          count: number;
        }
      ).count,
      appliedMigrations,
    );
    const repository = new SqliteUserRepository(database);

    const admin = repository.bootstrapSuperAdmin({
      telegramId: 100,
      username: "root",
      firstName: "Root",
      lastName: null,
    });
    const member = repository.register({
      telegramId: 200,
      username: "member",
      firstName: "Member",
      lastName: "Account",
    });

    assert.equal(admin.status, "verified");
    assert.equal(member.status, "pending");
    const usersRole = repository.listRoles().find((role) => role.name === "users");
    assert.ok(usersRole);
    assert.deepEqual(repository.listUserRoles(200), [usersRole.id]);
    assert.equal(repository.hasPermission(100, "verification:read"), true);
    assert.equal(repository.hasPermission(200, "verification:read"), false);
    assert.equal(repository.hasPermission(200, "verification:verify"), false);
    assert.equal(repository.hasPermission(200, "settings:panel"), true);
    repository.setStatus(200, "verified");
    assert.equal(repository.hasPermission(200, "settings:panel"), true);
    assert.equal(repository.hasPermission(200, "settings:timezone"), true);
    assert.equal(repository.hasPermission(200, "settings:language"), true);
    assert.equal(repository.hasPermission(200, "admin:panel"), false);
    assert.equal(repository.hasPermission(200, "admin:users"), false);
    repository.setStatus(200, "pending");
    const panelPermission = repository
      .listPermissions()
      .find((permission) => permission.name === "verification:read");
    const superAdminRole = repository.listRoles().find((role) => role.name === "super_admin");
    assert.ok(panelPermission && superAdminRole);
    assert.equal(superAdminRole.permissions.length, Object.values(PERMISSIONS).length);
    assert.throws(
      () => repository.setRolePermissionById(superAdminRole.id, panelPermission.id, false),
      /super_admin role permissions cannot be changed/i,
    );
    assert.throws(() => repository.deleteRole(usersRole.id), /users role cannot be deleted/i);
    assert.throws(
      () => repository.setRolePermissionById(usersRole.id, panelPermission.id, true),
      /users role permissions cannot be changed/i,
    );
    assert.throws(
      () => repository.updateRole(usersRole.id, "members", "Other"),
      /users role cannot be renamed/i,
    );
    assert.deepEqual(
      repository.listUsersWithPermissions(["verification:verify", "verification:reject"]),
      [admin],
    );
    assert.equal(repository.countPendingRequests(), 1);
    assert.equal(repository.listPendingRequests(0, 5)[0]?.telegramId, 200);
    assert.equal(repository.hasPendingVerificationRequest(200), true);
    assert.equal(repository.deletePendingVerificationRequest(200), true);
    assert.equal(repository.findByTelegramId(200)?.status, "pending");
    assert.equal(repository.countPendingRequests(), 0);
    repository.register({
      telegramId: 200,
      username: "member",
      firstName: "Member",
      lastName: "Account",
    });
    assert.deepEqual(repository.listUserRoles(200), [usersRole.id]);
    assert.equal(repository.hasPendingVerificationRequest(200), true);
    assert.equal(repository.countPendingRequests(), 1);

    repository.setTimeZone(200, "Europe/London");
    assert.equal(repository.getTimeZone(200), "Europe/London");
    assert.equal(repository.getLanguage(200), "id");
    repository.setLanguage(200, "en");
    assert.equal(repository.getLanguage(200), "en");
    assert.equal(repository.listRoles().length, 2);
    const approvalRole = repository.createRole("account_approver", "Review requests");
    const blockPermission = repository
      .listPermissions()
      .find((item) => item.name === "users:block");
    const verifyPermission = repository
      .listPermissions()
      .find((item) => item.name === "verification:verify");
    assert.ok(superAdminRole && blockPermission && panelPermission && verifyPermission);
    assert.equal(repository.countRoleMembers(superAdminRole.id), 1);
    assert.equal(repository.listPermissions().length, Object.values(PERMISSIONS).length);
    assert.deepEqual(repository.listUserRoles(200), [usersRole.id]);
    assert.equal(repository.hasPermission(200, "verification:read"), false);
    repository.setRolePermissionById(approvalRole.id, blockPermission.id, true);
    repository.setRolePermissionById(approvalRole.id, verifyPermission.id, true);
    assert.equal(
      repository.findRoleById(approvalRole.id)?.permissions.includes("users:block"),
      true,
    );
    repository.setRolePermissionById(approvalRole.id, blockPermission.id, false);
    repository.setStatus(200, "verified");
    repository.setUserRole(200, approvalRole.id, true);
    assert.throws(
      () => repository.setRolePermissionById(approvalRole.id, panelPermission.id, false),
      /retain permission/i,
    );
    assert.equal(repository.getTimeZone(100), "Asia/Jakarta");
    assert.equal(repository.hasPermission(200, "verification:verify"), true);
    repository.addAuditEntry(100, 200, "role_grant");
    repository.addAuditEntry(100, 200, "verify");
    repository.addAuditEntry(100, 200, "delete_request");
    assert.equal(
      (
        database
          .prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'verify'")
          .get() as { count: number }
      ).count,
      1,
    );
    assert.equal(
      (
        database
          .prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'delete_request'")
          .get() as { count: number }
      ).count,
      1,
    );
    repository.setStatus(200, "pending");
    repository.setUserRole(200, approvalRole.id, false);
    assert.equal(repository.hasPermission(200, "verification:verify"), false);
    repository.setStatus(200, "verified");
    repository.setUserRole(200, approvalRole.id, true);

    repository.setStatus(200, "verified");
    assert.equal(repository.countPendingRequests(), 0);
    assert.equal(repository.findByTelegramId(200)?.status, "verified");
    repository.setStatus(200, "blocked");
    repository.register({
      telegramId: 200,
      username: "member-new",
      firstName: "Still blocked",
      lastName: null,
    });
    assert.equal(repository.findByTelegramId(200)?.status, "blocked");
    assert.equal(repository.countPendingRequests(), 0);
    assert.equal(
      (database.prepare("SELECT COUNT(*) AS count FROM role_audit_logs").get() as { count: number })
        .count,
      1,
    );
    assert.equal(
      (database.prepare("SELECT COUNT(*) AS count FROM audit_logs").get() as { count: number })
        .count,
      2,
    );
    database.close();
  });
});
