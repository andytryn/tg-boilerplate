import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  Language,
  PendingRequest,
  Permission,
  PermissionDefinition,
  RoleDefinition,
  User,
  UserStatus,
} from "../domain/user.js";
import { PERMISSIONS } from "../domain/user.js";
import type { UserRepository } from "./ports/user-repository.js";
import { UserService } from "./user-service.js";

class MemoryUserRepository implements UserRepository {
  private readonly users = new Map<number, User>();
  private readonly permissions = new Map<number, Set<Permission>>();
  private readonly pendingRequests = new Set<number>();
  private readonly timeZones = new Map<number, string>();
  private readonly languages = new Map<number, Language>();
  private readonly rolePermissions = new Set<Permission>([
    PERMISSIONS.VERIFICATION_READ,
    PERMISSIONS.VERIFICATION_VERIFY,
    PERMISSIONS.VERIFICATION_REJECT,
  ]);
  readonly audit: string[] = [];
  private readonly moderatorIds = new Set<number>();

  findByTelegramId(telegramId: number): User | null {
    return this.users.get(telegramId) ?? null;
  }

  listUsersWithPermissions(requiredPermissions: Permission[]): User[] {
    return [...this.users.values()].filter(
      (user) =>
        user.status === "verified" &&
        requiredPermissions.some((permission) => this.hasPermission(user.telegramId, permission)),
    );
  }

  hasPermission(telegramId: number, permission: Permission): boolean {
    return this.permissions.get(telegramId)?.has(permission) ?? false;
  }

  isModerator(telegramId: number): boolean {
    return this.moderatorIds.has(telegramId);
  }

  listRoles(): RoleDefinition[] {
    return [
      { name: "super_admin", description: "Full access", permissions: Object.values(PERMISSIONS) },
      { name: "moderator", description: "Review users", permissions: [...this.rolePermissions] },
    ];
  }

  countRoleMembers(_roleName: string): number {
    return this.moderatorIds.size;
  }

  listPermissions(): PermissionDefinition[] {
    return Object.values(PERMISSIONS).map((name) => ({ name, description: name }));
  }

  setRolePermission(_roleName: string, permission: Permission, enabled: boolean): void {
    if (enabled) this.rolePermissions.add(permission);
    else this.rolePermissions.delete(permission);
  }

  getLanguage(telegramId: number): Language {
    return this.languages.get(telegramId) ?? "id";
  }

  setLanguage(telegramId: number, language: Language): void {
    this.languages.set(telegramId, language);
  }

  setModerator(telegramId: number, enabled: boolean): void {
    if (enabled) {
      this.moderatorIds.add(telegramId);
      this.permissions.set(telegramId, new Set(this.rolePermissions));
    } else {
      this.moderatorIds.delete(telegramId);
      this.permissions.delete(telegramId);
    }
  }

  register(input: {
    telegramId: number;
    username: string | null;
    firstName: string;
    lastName: string | null;
  }): User {
    const existing = this.findByTelegramId(input.telegramId);
    const now = new Date().toISOString();
    const user: User = existing
      ? {
          ...existing,
          ...input,
          status: existing.status === "rejected" ? "pending" : existing.status,
          updatedAt: now,
        }
      : { ...input, status: "pending", createdAt: now, updatedAt: now };
    this.users.set(user.telegramId, user);
    if (user.status === "pending") this.pendingRequests.add(user.telegramId);
    return user;
  }

  bootstrapSuperAdmin(input: {
    telegramId: number;
    username: string | null;
    firstName: string;
    lastName: string | null;
  }): User {
    const now = new Date().toISOString();
    const user: User = {
      ...input,
      status: "verified",
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(user.telegramId, user);
    this.permissions.set(user.telegramId, new Set(Object.values(PERMISSIONS)));
    return user;
  }

  setStatus(telegramId: number, status: UserStatus): User | null {
    const user = this.findByTelegramId(telegramId);
    if (!user) return null;
    const updated = { ...user, status, updatedAt: new Date().toISOString() };
    this.users.set(telegramId, updated);
    if (status === "pending") this.pendingRequests.add(telegramId);
    else this.pendingRequests.delete(telegramId);
    return updated;
  }

  listUsers(status: UserStatus, offset: number, limit: number): User[] {
    return [...this.users.values()]
      .filter((user) => user.status === status)
      .slice(offset, offset + limit);
  }

  countUsers(status: UserStatus): number {
    return [...this.users.values()].filter((user) => user.status === status).length;
  }

  listPendingRequests(offset: number, limit: number): PendingRequest[] {
    return [...this.pendingRequests]
      .flatMap((id) => {
        const user = this.findByTelegramId(id);
        return user ? [{ ...user, requestedAt: user.createdAt }] : [];
      })
      .slice(offset, offset + limit);
  }

  hasPendingVerificationRequest(telegramId: number): boolean {
    return this.pendingRequests.has(telegramId);
  }

  deletePendingVerificationRequest(telegramId: number): boolean {
    return this.pendingRequests.delete(telegramId);
  }

  countPendingRequests(): number {
    return this.pendingRequests.size;
  }

  getTimeZone(telegramId: number): string {
    return this.timeZones.get(telegramId) ?? "Asia/Jakarta";
  }

  setTimeZone(telegramId: number, timeZone: string): void {
    this.timeZones.set(telegramId, timeZone);
  }

  addAuditEntry(
    _actorTelegramId: number,
    targetTelegramId: number,
    action:
      | "verify"
      | "reject"
      | "unverify"
      | "block"
      | "unblock"
      | "delete_request"
      | "role_grant"
      | "role_revoke",
  ): void {
    this.audit.push(`${action}:${targetTelegramId}`);
  }
}

function register(
  service: UserService,
  telegramId: number,
  firstName = `User ${telegramId}`,
): User {
  return service.register({ telegramId, username: null, firstName, lastName: null });
}

describe("UserService", () => {
  it("only bootstraps the configured administrator and keeps new accounts pending", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    const firstUser = register(service, 200, "First");
    const administrator = register(service, 100, "Administrator");

    assert.equal(firstUser.status, "pending");
    assert.equal(administrator.status, "verified");
    assert.equal(service.countPendingRequests(100), 1);
    assert.equal(service.isTrustedAdmin(100), true);
    assert.equal(service.isTrustedAdmin(200), false);
  });

  it("allows an authorized administrator to approve a pending account and audits it", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");

    const approved = service.moderate(100, 200, "verify");
    assert.equal(approved?.status, "verified");
    assert.equal(service.countPendingRequests(100), 0);
    assert.deepEqual(repository.audit, ["verify:200"]);
  });

  it("denies moderation by unprivileged users and protects the configured super administrator", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");
    register(service, 300, "Other");

    assert.throws(() => service.moderate(200, 300, "verify"), /permission/i);
    assert.throws(() => service.moderate(100, 100, "block"), /cannot moderate/i);
    assert.equal(service.moderate(100, 200, "verify")?.status, "verified");
    assert.throws(() => service.moderate(100, 200, "verify"), /status verified/);
  });

  it("reopens rejected requests on a subsequent registration", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");

    service.moderate(100, 200, "reject");
    assert.equal(service.findByTelegramId(200)?.status, "rejected");
    assert.equal(register(service, 200, "Member again").status, "pending");
    assert.equal(service.countPendingRequests(100), 1);
  });

  it("deletes only a pending verification request and allows the user to reapply", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");

    const result = service.moderate(100, 200, "delete_request");
    assert.equal(result?.status, "pending");
    assert.equal(service.findByTelegramId(200)?.status, "pending");
    assert.equal(service.hasPendingVerificationRequest(200), false);
    assert.equal(service.countPendingRequests(100), 0);
    assert.deepEqual(repository.audit, ["delete_request:200"]);

    register(service, 200, "Member again");
    assert.equal(service.findByTelegramId(200)?.status, "pending");
    assert.equal(service.hasPendingVerificationRequest(200), true);
    assert.equal(service.countPendingRequests(100), 1);
  });

  it("lets only the super administrator assign a moderator to a verified account", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");
    register(service, 300, "Pending");
    service.moderate(100, 200, "verify");

    service.setModerator(100, 200, true);
    assert.equal(service.isModerator(200), true);
    assert.equal(service.hasPermission(200, PERMISSIONS.VERIFICATION_VERIFY), true);
    assert.deepEqual(repository.audit, ["verify:200", "role_grant:200"]);
    assert.throws(() => service.setModerator(200, 300, true), /permission/i);
    assert.throws(() => service.setModerator(100, 300, true), /verified accounts/i);
    service.setModerator(100, 200, false);
    assert.equal(service.isModerator(200), false);
    assert.equal(service.hasPermission(200, PERMISSIONS.VERIFICATION_VERIFY), false);
  });

  it("blocks pending requests and returns unblocked accounts to pending", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");

    assert.equal(service.moderate(100, 200, "block")?.status, "blocked");
    assert.equal(service.countPendingRequests(100), 0);
    assert.equal(register(service, 200, "Still blocked").status, "blocked");

    register(service, 300, "Verified member");
    service.moderate(100, 300, "verify");
    assert.equal(service.moderate(100, 300, "block")?.status, "blocked");
    assert.equal(service.moderate(100, 300, "unblock")?.status, "pending");
    assert.equal(service.countPendingRequests(100), 1);
    assert.equal(register(service, 300, "Pending again").status, "pending");
  });

  it("lists only verified users who can read verification requests", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    register(service, 100, "Administrator");
    register(service, 200, "Moderator");
    register(service, 300, "Pending user");
    service.moderate(100, 200, "verify");
    service.setModerator(100, 200, true);
    register(service, 400, "Read-only admin");
    service.moderate(100, 400, "verify");
    service.setRolePermission(100, "moderator", PERMISSIONS.VERIFICATION_VERIFY, false);
    service.setRolePermission(100, "moderator", PERMISSIONS.VERIFICATION_REJECT, false);
    service.setRolePermission(100, "moderator", PERMISSIONS.USERS_BLOCK, false);
    service.setModerator(100, 400, true);

    assert.deepEqual(service.listVerificationReviewers(), [100, 200]);
  });

  it("lists roles and permissions and safely updates moderator capabilities", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    register(service, 100, "Administrator");
    assert.equal(service.listRoles(100).length, 2);
    assert.equal(service.listPermissions(100).length, 5);
    service.setRolePermission(100, "moderator", PERMISSIONS.USERS_BLOCK, true);
    assert.equal(
      service
        .listRoles(100)
        .find((role) => role.name === "moderator")
        ?.permissions.includes(PERMISSIONS.USERS_BLOCK),
      true,
    );
    assert.throws(
      () => service.setRolePermission(100, "super_admin", PERMISSIONS.USERS_BLOCK, false),
      /cannot be changed/i,
    );
    assert.throws(
      () => service.setRolePermission(100, "moderator", PERMISSIONS.ROLES_MANAGE, true),
      /cannot be granted/i,
    );
    const member = register(service, 200, "Member");
    assert.throws(() => service.listRoles(member.telegramId), /permission/i);
    assert.throws(
      () =>
        service.setRolePermission(member.telegramId, "moderator", PERMISSIONS.USERS_BLOCK, true),
      /permission/i,
    );
  });

  it("stores language per verified account", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");
    assert.equal(service.getLanguage(100), "id");
    assert.equal(service.setLanguage(100, "en"), "en");
    assert.equal(service.getLanguage(100), "en");
    assert.equal(service.getLanguage(200), "id");
    assert.throws(() => service.setLanguage(200, "en"), /verified/i);
  });

  it("validates and stores time zone per verified user", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");
    assert.equal(service.setTimeZone(100, "America/New_York"), "America/New_York");
    assert.equal(service.getTimeZone(100), "America/New_York");
    assert.throws(() => service.setTimeZone(100, "GMT+8"), /invalid/i);
    assert.equal(service.getTimeZone(200), "Asia/Jakarta");
    assert.throws(() => service.setTimeZone(200, "Mars/Olympus"), /verified/i);
    assert.throws(() => service.setTimeZone(100, "Mars/Olympus"), /invalid/i);
  });
});
