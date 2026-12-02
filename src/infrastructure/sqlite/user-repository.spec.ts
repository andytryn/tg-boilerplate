import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";
import { describe, it } from "node:test";
import { resolve } from "node:path";
import { SqliteUserRepository } from "./user-repository.js";

describe("SqliteUserRepository", () => {
  it("applies the initial schema and persists registration, permissions, settings, and audit", () => {
    const database = new Database(":memory:");
    database.pragma("foreign_keys = ON");
    const schema = readFileSync(resolve("db/migrations/20261202000000_initial_schema.sql"), "utf8")
      .split("-- migrate:down")[0]
      .replace(/^-- migrate:up\\s*/, "");
    database.exec(schema);
    database
      .prepare("INSERT INTO schema_migrations (version) VALUES (?)")
      .run("test-initial-schema");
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
      1,
    );
    database.close();
  });
});
