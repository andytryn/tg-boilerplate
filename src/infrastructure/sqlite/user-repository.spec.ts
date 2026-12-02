import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { describe, it } from "node:test";
import { resolve } from "node:path";
import { applyMigrationFile, applyMigrations } from "./migration-runner.js";
import { SqliteUserRepository } from "./user-repository.js";

describe("SqliteUserRepository", () => {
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
    assert.equal(repository.hasPermission(100, "verification:read"), true);
    assert.equal(repository.hasPermission(200, "verification:read"), false);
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
    assert.equal(repository.hasPendingVerificationRequest(200), true);
    assert.equal(repository.countPendingRequests(), 1);

    repository.setTimeZone(200, "Europe/London");
    assert.equal(repository.getTimeZone(200), "Europe/London");
    assert.equal(repository.getLanguage(200), "id");
    repository.setLanguage(200, "en");
    assert.equal(repository.getLanguage(200), "en");
    assert.equal(repository.listRoles().length, 2);
    assert.equal(repository.countRoleMembers("super_admin"), 1);
    assert.equal(repository.listPermissions().length, 5);
    repository.setRolePermission("moderator", "users:block", true);
    assert.equal(
      repository
        .listRoles()
        .find((role) => role.name === "moderator")
        ?.permissions.includes("users:block"),
      true,
    );
    repository.setRolePermission("moderator", "users:block", false);
    assert.throws(
      () => repository.setRolePermission("moderator", "verification:read", false),
      /active users/i,
    );
    assert.equal(repository.getTimeZone(100), "Asia/Jakarta");

    repository.setModerator(200, true);
    assert.equal(repository.isModerator(200), true);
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
    repository.setModerator(200, false);
    assert.equal(repository.hasPermission(200, "verification:verify"), false);
    repository.setModerator(200, true);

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
