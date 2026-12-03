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
  private readonly pendingRequests = new Set<number>();
  private readonly timeZones = new Map<number, string>();
  private readonly languages = new Map<number, Language>();
  readonly audit: string[] = [];
  private readonly roles: RoleDefinition[] = [
    {
      id: 1,
      name: "super_admin",
      description: "Full access",
      permissions: Object.values(PERMISSIONS),
    },
    {
      id: 2,
      name: "users",
      description: "Default users",
      permissions: [
        PERMISSIONS.MENU_SETTINGS_PANEL,
        PERMISSIONS.MENU_TIMEZONE,
        PERMISSIONS.MENU_LANGUAGE,
      ],
    },
  ];
  private readonly customPermissions: PermissionDefinition[] = [];
  private readonly assignedRoles = new Map<number, Set<number>>();
  private nextRoleId = 3;
  private nextPermissionId = Object.values(PERMISSIONS).length + 1;

  findByTelegramId(telegramId: number): User | null {
    return this.users.get(telegramId) ?? null;
  }

  removeRolePermission(roleName: string, permission: Permission): void {
    const role = this.roles.find((item) => item.name === roleName);
    if (role) role.permissions = role.permissions.filter((item) => item !== permission);
  }

  listUsersWithPermissions(requiredPermissions: Permission[]): User[] {
    return [...this.users.values()].filter(
      (user) =>
        user.status === "verified" &&
        requiredPermissions.some((permission) => this.hasPermission(user.telegramId, permission)),
    );
  }

  hasPermission(telegramId: number, permission: Permission): boolean {
    const user = this.users.get(telegramId);
    const assignedRoleIds = this.assignedRoles.get(telegramId);
    return (
      user?.status === "verified" &&
      this.roles.some(
        (role) => assignedRoleIds?.has(role.id) && role.permissions.includes(permission),
      )
    );
  }

  listRoles(): RoleDefinition[] {
    return this.roles;
  }

  findRoleById(roleId: number): RoleDefinition | null {
    return this.listRoles().find((role) => role.id === roleId) ?? null;
  }

  createRole(name: string, description: string): RoleDefinition {
    if (this.roles.some((item) => item.name === name)) throw new Error("Role name already exists");
    const role = { id: this.nextRoleId++, name, description, permissions: [] };
    this.roles.push(role);
    return role;
  }

  updateRole(roleId: number, name: string, description: string): RoleDefinition {
    const role = this.roles.find((item) => item.id === roleId);
    if (role?.name === "users") throw new Error("The users role cannot be renamed or edited.");
    if (role?.name === "super_admin") throw new Error("Role not found");
    if (!role) throw new Error("Role not found");
    if (this.roles.some((item) => item.id !== roleId && item.name === name)) {
      throw new Error("Role name already exists");
    }
    role.name = name;
    role.description = description;
    return role;
  }

  deleteRole(roleId: number): boolean {
    const role = this.findRoleById(roleId);
    if (role?.name === "users") throw new Error("The users role cannot be deleted.");
    if (this.countRoleAssignments(roleId) > 0) {
      throw new Error("Remove this role from all users before deleting it.");
    }
    const index = this.roles.findIndex((item) => item.id === roleId && item.name !== "super_admin");
    if (index < 0) return false;
    this.roles.splice(index, 1);
    return true;
  }

  countRoleMembers(roleId: number): number {
    return [...this.assignedRoles.entries()].filter(
      ([telegramId, roles]) =>
        roles.has(roleId) && this.users.get(telegramId)?.status === "verified",
    ).length;
  }

  countRoleAssignments(roleId: number): number {
    return [...this.assignedRoles.values()].filter((roles) => roles.has(roleId)).length;
  }

  listPermissions(): PermissionDefinition[] {
    return [
      ...Object.values(PERMISSIONS).map((name, index) => ({
        id: index + 1,
        name,
        description: name,
      })),
      ...this.customPermissions,
    ];
  }

  findPermissionById(permissionId: number): PermissionDefinition | null {
    return this.listPermissions().find((permission) => permission.id === permissionId) ?? null;
  }

  createPermission(name: string, description: string): PermissionDefinition {
    if (this.listPermissions().some((item) => item.name === name)) {
      throw new Error("Permission name already exists");
    }
    const permission = { id: this.nextPermissionId++, name, description };
    this.customPermissions.push(permission);
    const superAdmin = this.roles.find((role) => role.name === "super_admin");
    if (superAdmin && !superAdmin.permissions.includes(name)) superAdmin.permissions.push(name);
    return permission;
  }

  updatePermission(permissionId: number, name: string, description: string): PermissionDefinition {
    const permission = this.customPermissions.find((item) => item.id === permissionId);
    if (!permission) throw new Error("Permission not found");
    if (this.listPermissions().some((item) => item.id !== permissionId && item.name === name)) {
      throw new Error("Permission name already exists");
    }
    permission.name = name;
    permission.description = description;
    return permission;
  }

  deletePermission(permissionId: number): boolean {
    const index = this.customPermissions.findIndex((item) => item.id === permissionId);
    if (index < 0) return false;
    this.customPermissions.splice(index, 1);
    return true;
  }

  setRolePermissionById(roleId: number, permissionId: number, enabled: boolean): void {
    const role = this.findRoleById(roleId);
    const permission = this.findPermissionById(permissionId);
    if (!role || !permission) throw new Error("Role or permission not found");
    if (role.name === "super_admin" || role.name === "users") {
      throw new Error(`The ${role.name} role permissions cannot be changed`);
    }
    if (enabled && permission.name === PERMISSIONS.ROLES_MANAGE) {
      throw new Error("Role management is restricted to the configured super administrator.");
    }
    role.permissions = enabled
      ? [...new Set([...role.permissions, permission.name])]
      : role.permissions.filter((item) => item !== permission.name);
  }

  listUserRoles(telegramId: number): number[] {
    return [...(this.assignedRoles.get(telegramId) ?? [])];
  }

  setUserRole(telegramId: number, roleId: number, enabled: boolean): void {
    const roles = this.assignedRoles.get(telegramId) ?? new Set<number>();
    const role = this.findRoleById(roleId);
    if (!role) throw new Error("Role not found.");
    if (enabled) {
      if (role.name === "super_admin") {
        throw new Error("The super_admin role is assigned only through configured bootstrap.");
      }
      if (role.name === "users") {
        throw new Error("The default users role is assigned automatically during registration.");
      }
      if (this.users.get(telegramId)?.status !== "verified") {
        throw new Error("Only verified accounts can receive a role.");
      }
      if (
        [...roles].some(
          (assignedRoleId) => this.findRoleById(assignedRoleId)?.name === "super_admin",
        )
      ) {
        throw new Error("The configured super administrator role cannot be changed.");
      }
      this.assignedRoles.set(telegramId, new Set([roleId]));
      return;
    }
    if (role.name === "users") {
      throw new Error("The users role cannot be removed from an account.");
    }
    if (role.name === "super_admin") {
      throw new Error("The super_admin role can only be removed through configured bootstrap.");
    }
    if (
      [...roles].some((assignedRoleId) => this.findRoleById(assignedRoleId)?.name === "super_admin")
    ) {
      throw new Error("The configured super administrator role cannot be changed.");
    }
    roles.delete(roleId);
    if (roles.size === 0) roles.add(2);
    this.assignedRoles.set(telegramId, roles);
  }

  getLanguage(telegramId: number): Language {
    return this.languages.get(telegramId) ?? "id";
  }

  setLanguage(telegramId: number, language: Language): void {
    this.languages.set(telegramId, language);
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
    if (!this.assignedRoles.has(user.telegramId))
      this.assignedRoles.set(user.telegramId, new Set([2]));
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
    this.assignedRoles.set(user.telegramId, new Set([1]));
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

  addRoleAuditEntry(
    actorTelegramId: number,
    targetTelegramId: number,
    action: "role_grant" | "role_revoke",
    roleName: string,
  ): void {
    this.audit.push(`${action}:${targetTelegramId}:${roleName}:${actorTelegramId}`);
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
  it("assigns the default users role on registration without granting access before verification", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    const firstUser = register(service, 200, "First");
    const administrator = register(service, 100, "Administrator");

    assert.equal(firstUser.status, "pending");
    assert.equal(administrator.status, "verified");
    assert.equal(service.countPendingRequests(100), 1);
    assert.equal(service.isTrustedAdmin(100), true);
    assert.equal(service.isTrustedAdmin(200), false);
    assert.equal(
      Object.values(PERMISSIONS).every((permission) => service.hasPermission(100, permission)),
      true,
    );
    assert.equal(service.canAccessSettingsMenu(100), true);
    assert.equal(service.canAccessTimeZoneMenu(100), true);
    assert.equal(service.canAccessLanguageMenu(100), true);
    assert.equal(service.canAccessBotMenu(100), true);
    assert.equal(service.canRestartBot(100), true);
    assert.equal(service.canShutdownBot(100), true);
    assert.equal(service.canAccessAdminPanel(100), true);
    assert.equal(service.canAccessUserMenu(100), true);
    assert.equal(service.canAccessRoleMenu(100), true);
    assert.equal(service.canAccessPermissionMenu(100), true);
    assert.equal(service.canAccessRoleDetail(100), true);
    assert.equal(service.canAccessPermissionDetail(100), true);
    assert.equal(service.canAccessUserList(100, "verified"), true);
    assert.equal(service.canAccessUserList(100, "pending"), true);
    assert.equal(service.canAccessUserList(100, "rejected"), true);
    assert.equal(service.canAccessUserList(100, "blocked"), true);
    assert.equal(service.canAccessUserDetail(100), true);
    assert.equal(service.canAssignUserRoles(100), true);
    assert.deepEqual(service.listAssignedRoles(100, 100), [1]);
    assert.deepEqual(service.listAssignedRoles(100, 200), [2]);
    assert.equal(service.hasPermission(200, PERMISSIONS.VERIFICATION_READ), false);
    assert.equal(service.listRoles(100).find((role) => role.id === 2)?.name, "users");
    assert.equal(service.canAccessSettingsMenu(200), false);
    assert.equal(service.canAccessTimeZoneMenu(200), false);
    assert.equal(service.canAccessLanguageMenu(200), false);
    assert.equal(service.canAccessAdminPanel(200), false);
    service.moderate(100, 200, "verify");
    assert.equal(service.canAccessSettingsMenu(200), true);
    assert.equal(service.canAccessTimeZoneMenu(200), true);
    assert.equal(service.canAccessLanguageMenu(200), true);
    assert.equal(service.canAccessAdminPanel(200), false);
    assert.equal(service.canAccessUserMenu(200), false);
    assert.equal(service.canAccessUserList(200, "verified"), false);
    assert.equal(service.canAccessUserDetail(200), false);
    assert.equal(service.canAssignUserRoles(200), false);
    assert.equal(service.canAccessRoleMenu(200), false);
    assert.equal(service.canAccessPermissionMenu(200), false);
    assert.equal(service.canAccessBotMenu(200), false);
    assert.equal(service.canRestartBot(200), false);
    assert.equal(service.canShutdownBot(200), false);
    assert.equal(service.setLanguage(200, "en"), "en");
    assert.equal(service.setTimeZone(200, "America/New_York"), "America/New_York");
    assert.equal(service.hasPermission(200, PERMISSIONS.VERIFICATION_READ), false);
    assert.equal(service.hasPermission(200, PERMISSIONS.VERIFICATION_VERIFY), false);
    assert.deepEqual(service.listAssignedRoles(100, 200), [2]);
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

  it("assigns a dynamically created role to verified users and audits its name", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");
    register(service, 300, "Pending");
    service.moderate(100, 200, "verify");

    const accountApprover = service.createRole(100, "account_approver", "Review user accounts");
    const verifyPermission = service
      .listPermissions(100, PERMISSIONS.MENU_USERS)
      .find((item) => item.name === PERMISSIONS.VERIFICATION_VERIFY);
    const readPermission = service
      .listPermissions(100, PERMISSIONS.MENU_USERS)
      .find((item) => item.name === PERMISSIONS.VERIFICATION_READ);
    assert.ok(verifyPermission && readPermission);
    service.setRolePermissionById(100, accountApprover.id, verifyPermission.id, true);
    service.setRolePermissionById(100, accountApprover.id, readPermission.id, true);
    service.assignRole(100, 200, accountApprover.id);
    assert.equal(service.hasPermission(200, PERMISSIONS.VERIFICATION_VERIFY), true);
    assert.deepEqual(service.listAssignedRoles(100, 200), [accountApprover.id]);
    assert.deepEqual(repository.audit, ["verify:200", "role_grant:200:account_approver:100"]);
    assert.throws(() => service.assignRole(200, 300, accountApprover.id), /permission/i);
    assert.throws(() => service.assignRole(100, 300, accountApprover.id), /verified accounts/i);
    service.assignRole(100, 200, accountApprover.id);
    assert.deepEqual(service.listAssignedRoles(100, 200), [2]);
    assert.equal(service.hasPermission(200, PERMISSIONS.VERIFICATION_VERIFY), false);
    assert.deepEqual(repository.audit.at(-1), "role_revoke:200:account_approver:100");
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

  it("lists only verified users whose explicitly assigned roles have review permissions", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    register(service, 100, "Administrator");
    register(service, 200, "Approval admin");
    register(service, 300, "Pending user");
    service.moderate(100, 200, "verify");
    register(service, 400, "Read-only admin");
    service.moderate(100, 400, "verify");
    const accountApprover = service.createRole(100, "account_approver", "Review requests");
    const reader = service.createRole(100, "reader", "Read requests");
    const usersMenuPermission = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((item) => item.name === PERMISSIONS.MENU_USERS);
    const panelMenuPermission = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((item) => item.name === PERMISSIONS.MENU_ADMIN_PANEL);
    const readPermission = service
      .listPermissions(100, PERMISSIONS.MENU_USERS)
      .find((item) => item.name === PERMISSIONS.VERIFICATION_READ);
    const verifyPermission = service
      .listPermissions(100, PERMISSIONS.MENU_USERS)
      .find((item) => item.name === PERMISSIONS.VERIFICATION_VERIFY);
    const rejectPermission = service
      .listPermissions(100, PERMISSIONS.MENU_USERS)
      .find((item) => item.name === PERMISSIONS.VERIFICATION_REJECT);
    const pendingListPermission = service
      .listPermissions(100, PERMISSIONS.MENU_USERS)
      .find((item) => item.name === PERMISSIONS.MENU_USERS_PENDING);
    const detailPermission = service
      .listPermissions(100, PERMISSIONS.MENU_USERS)
      .find((item) => item.name === PERMISSIONS.MENU_USER_DETAIL);
    assert.ok(
      usersMenuPermission &&
        panelMenuPermission &&
        readPermission &&
        verifyPermission &&
        rejectPermission &&
        pendingListPermission &&
        detailPermission,
    );
    service.setRolePermissionById(100, accountApprover.id, usersMenuPermission.id, true);
    service.setRolePermissionById(100, accountApprover.id, panelMenuPermission.id, true);
    service.setRolePermissionById(100, accountApprover.id, readPermission.id, true);
    service.setRolePermissionById(100, accountApprover.id, verifyPermission.id, true);
    service.setRolePermissionById(100, accountApprover.id, rejectPermission.id, true);
    service.setRolePermissionById(100, accountApprover.id, pendingListPermission.id, true);
    service.setRolePermissionById(100, accountApprover.id, detailPermission.id, true);
    service.setRolePermissionById(100, reader.id, readPermission.id, true);
    service.assignRole(100, 200, accountApprover.id);
    service.assignRole(100, 400, reader.id);

    assert.deepEqual(service.listVerificationReviewers(), [100, 200]);
  });

  it("requires the bot menu and the independent action permission for each process control", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");

    repository.removeRolePermission("super_admin", PERMISSIONS.MENU_BOT_SETTINGS);
    assert.equal(service.canAccessBotMenu(100), false);
    assert.equal(service.canRestartBot(100), false);
    assert.equal(service.canShutdownBot(100), false);
    assert.throws(() => service.requireBotAction(100, "restart"), /permission/i);
    assert.throws(() => service.requireBotAction(100, "shutdown"), /permission/i);

    const freshRepository = new MemoryUserRepository();
    const freshService = new UserService(freshRepository, 100);
    register(freshService, 100, "Administrator");
    freshRepository.removeRolePermission("super_admin", PERMISSIONS.BOT_RESTART);
    assert.equal(freshService.canRestartBot(100), false);
    assert.equal(freshService.canShutdownBot(100), true);
    assert.throws(() => freshService.requireBotAction(100, "restart"), /permission/i);
    assert.doesNotThrow(() => freshService.requireBotAction(100, "shutdown"));
  });

  it("enforces each account-list category, account details, and role assignment separately", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");

    repository.removeRolePermission("super_admin", PERMISSIONS.MENU_USERS_ACTIVE);
    assert.throws(() => service.listUsers(100, "verified", 0, 5), /permission/i);
    assert.doesNotThrow(() => service.listPendingRequests(100, 0, 5));
    repository.removeRolePermission("super_admin", PERMISSIONS.MENU_USER_DETAIL);
    assert.equal(service.canAccessUserDetail(100), false);
    assert.throws(() => service.moderate(100, 200, "verify"), /permission/i);
    assert.throws(() => service.assignRole(100, 200, 3), /permission/i);
  });

  it("enforces role and permission detail and input permissions independently", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");

    repository.removeRolePermission("super_admin", PERMISSIONS.MENU_ROLE_DETAIL);
    assert.equal(service.canAccessRoleDetail(100), false);
    assert.throws(() => service.findRole(100, 1, PERMISSIONS.MENU_ROLE_DETAIL), /permission/i);
    assert.throws(() => service.setRolePermissionById(100, 3, 1, true), /permission/i);
    assert.throws(
      () => service.countRoleMembers(100, 1, PERMISSIONS.MENU_ROLE_DETAIL),
      /permission/i,
    );

    repository.removeRolePermission("super_admin", PERMISSIONS.MENU_PERMISSION_DETAIL);
    assert.equal(service.canAccessPermissionDetail(100), false);
    assert.throws(
      () => service.findPermission(100, 1, PERMISSIONS.MENU_PERMISSION_DETAIL),
      /permission/i,
    );
    assert.throws(
      () => service.listPermissions(100, PERMISSIONS.MENU_PERMISSION_DETAIL),
      /permission/i,
    );

    const editableRole = service.createRole(100, "editable_role", "Editable role");
    const editablePermission = service.createPermission(100, "content:view", "View content");
    repository.removeRolePermission("super_admin", PERMISSIONS.MENU_ROLE_INPUT);
    repository.removeRolePermission("super_admin", PERMISSIONS.MENU_PERMISSION_INPUT);
    assert.throws(() => service.createRole(100, "support_agent", "Support"), /permission/i);
    assert.throws(
      () => service.createPermission(100, "content:edit", "Edit content"),
      /permission/i,
    );
    assert.throws(
      () => service.updateRole(100, editableRole.id, "renamed_role", "Updated"),
      /permission/i,
    );
    assert.throws(() => service.deleteRole(100, editableRole.id), /permission/i);
    assert.throws(
      () => service.updatePermission(100, editablePermission.id, "content:read", "Read"),
      /permission/i,
    );
    assert.throws(() => service.deletePermission(100, editablePermission.id), /permission/i);
  });

  it("lists roles and permissions and controls role permission changes by database ID", () => {
    const service = new UserService(new MemoryUserRepository(), 100);
    register(service, 100, "Administrator");
    assert.equal(service.listRoles(100).length, 2);
    assert.equal(
      service.listPermissions(100, PERMISSIONS.MENU_ROLES).length,
      Object.values(PERMISSIONS).length,
    );
    assert.equal(service.listPermissions(100).length, Object.values(PERMISSIONS).length);
    const supportAgent = service.createRole(100, "support_agent", "Review requests");
    const blockPermission = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((item) => item.name === PERMISSIONS.USERS_BLOCK);
    const managePermission = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((item) => item.name === PERMISSIONS.ROLES_MANAGE);
    assert.ok(blockPermission && managePermission);
    service.setRolePermissionById(100, supportAgent.id, blockPermission.id, true);
    assert.equal(
      service.findRole(100, supportAgent.id)?.permissions.includes(PERMISSIONS.USERS_BLOCK),
      true,
    );
    assert.throws(
      () => service.setRolePermissionById(100, 1, blockPermission.id, false),
      /cannot be changed/i,
    );
    assert.throws(
      () => service.setRolePermissionById(100, supportAgent.id, managePermission.id, true),
      /restricted/i,
    );
    const member = register(service, 200, "Member");
    assert.throws(() => service.listRoles(member.telegramId), /permission/i);
    assert.throws(
      () =>
        service.setRolePermissionById(member.telegramId, supportAgent.id, blockPermission.id, true),
      /permission/i,
    );
  });

  it("supports dynamic role and permission CRUD while protecting built-in roles", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    const member = register(service, 200, "Member");
    service.moderate(100, member.telegramId, "verify");
    const role = service.createRole(100, "content_editor", "Manage editorial content");
    const permission = service.createPermission(100, "content:edit", "Edit content");
    assert.equal(service.hasPermission(100, permission.name), true);
    const panelPermission = service
      .listPermissions(100, PERMISSIONS.MENU_USERS)
      .find((item) => item.name === PERMISSIONS.VERIFICATION_READ);
    assert.ok(panelPermission);
    assert.equal(role.name, "content_editor");
    assert.equal(permission.name, "content:edit");
    service.setRolePermissionById(100, role.id, permission.id, true);
    service.setRolePermissionById(100, role.id, panelPermission.id, true);
    assert.equal(service.findRole(100, role.id)?.permissions.includes(permission.name), true);
    service.assignRole(100, member.telegramId, role.id);
    assert.deepEqual(service.listAssignedRoles(100, member.telegramId), [role.id]);
    assert.throws(() => service.deleteRole(100, role.id), /remove this role/i);
    assert.throws(
      () => service.updateRole(100, role.id, "renamed_role", "Description"),
      /assigned roles/i,
    );

    service.setRolePermissionById(100, role.id, permission.id, false);
    service.setRolePermissionById(100, role.id, panelPermission.id, false);
    service.assignRole(100, member.telegramId, role.id);
    service.deleteRole(100, role.id);
    service.updatePermission(100, permission.id, "content:publish", "Publish content");
    assert.equal(service.findPermission(100, permission.id)?.name, "content:publish");
    service.deletePermission(100, permission.id);
    assert.equal(service.findPermission(100, permission.id), null);

    const usersRole = service.findRole(100, 2);
    assert.ok(usersRole);
    assert.throws(() => service.deleteRole(100, 1), /super_admin/i);
    assert.throws(() => service.updateRole(100, 1, "custom_role", "Description"), /super_admin/i);
    assert.throws(() => service.deleteRole(100, usersRole.id), /users/i);
    assert.throws(() => service.updateRole(100, usersRole.id, "members", "Description"), /users/i);
    assert.throws(
      () => service.setRolePermissionById(100, usersRole.id, panelPermission.id, true),
      /users/i,
    );
    assert.throws(() => service.deletePermission(100, 1), /built-in/i);
    assert.throws(() => service.assignRole(100, member.telegramId, usersRole.id), /automatically/i);
    assert.throws(() => service.createRole(200, "unauthorized", "Role"), /permission/i);
    assert.throws(() => service.createRole(100, "Invalid Role", "Role"), /invalid role name/i);
    assert.throws(() => service.createPermission(100, "bad", " "), /description/i);
  });

  it("revokes assigned custom roles when a user loses verified status", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    const member = register(service, 200, "Member");
    service.moderate(100, member.telegramId, "verify");
    const role = service.createRole(100, "support_agent", "Support account");
    service.setRolePermissionById(
      100,
      role.id,
      repository.listPermissions().find((item) => item.name === PERMISSIONS.VERIFICATION_READ)
        ?.id ?? 1,
      true,
    );
    service.assignRole(100, member.telegramId, role.id);
    service.moderate(100, member.telegramId, "unverify");
    assert.deepEqual(service.listAssignedRoles(100, member.telegramId), [2]);
    assert.ok(repository.audit.some((entry) => entry.includes("role_revoke:200:support_agent")));
  });

  it("only grants custom roles to verified users and prevents privilege escalation", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    register(service, 200, "Pending");
    const supportAgent = service.createRole(100, "support_agent", "Support users");
    assert.throws(() => service.assignRole(100, 200, supportAgent.id), /verified/i);
    assert.throws(() => service.assignRole(100, 100, 3), /cannot change/i);
    assert.throws(() => service.assignRole(100, 200, 1), /super_admin/i);
  });

  it("stores language per verified account and checks its independent menu permission", () => {
    const repository = new MemoryUserRepository();
    const service = new UserService(repository, 100);
    register(service, 100, "Administrator");
    register(service, 200, "Member");
    assert.equal(service.getLanguage(100), "id");
    assert.equal(service.setLanguage(100, "en"), "en");
    assert.equal(service.getLanguage(100), "en");
    assert.equal(service.getLanguage(200), "id");
    assert.throws(() => service.setLanguage(200, "en"), /verified/i);
    const languagePermission = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((permission) => permission.name === PERMISSIONS.MENU_LANGUAGE);
    const timeZonePermission = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((permission) => permission.name === PERMISSIONS.MENU_TIMEZONE);
    const settingsMenuPermission = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((permission) => permission.name === PERMISSIONS.MENU_SETTINGS_PANEL);
    const panelPermission = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((permission) => permission.name === PERMISSIONS.VERIFICATION_READ);
    assert.ok(
      languagePermission && timeZonePermission && settingsMenuPermission && panelPermission,
    );
    const languageRole = service.createRole(100, "language_manager", "Manage language settings");
    service.setRolePermissionById(100, languageRole.id, languagePermission.id, true);
    service.setRolePermissionById(100, languageRole.id, timeZonePermission.id, true);
    service.setRolePermissionById(100, languageRole.id, settingsMenuPermission.id, true);
    service.setRolePermissionById(100, languageRole.id, panelPermission.id, true);
    service.moderate(100, 200, "verify");
    service.assignRole(100, 200, languageRole.id);
    assert.equal(service.canAccessSettingsMenu(200), true);
    assert.equal(service.canAccessLanguageMenu(200), true);
    assert.equal(service.canAccessTimeZoneMenu(200), true);
    assert.equal(service.canAccessAdminPanel(200), false);
    assert.equal(service.hasPermission(200, PERMISSIONS.MENU_TIMEZONE), true);
    assert.equal(service.setTimeZone(200, "America/New_York"), "America/New_York");
    assert.equal(service.setLanguage(200, "en"), "en");

    const settingsOnlyRole = service.createRole(100, "settings_panel", "Open settings");
    service.setRolePermissionById(100, settingsOnlyRole.id, settingsMenuPermission.id, true);
    register(service, 300, "Settings user");
    service.moderate(100, 300, "verify");
    service.setRolePermissionById(100, settingsOnlyRole.id, languagePermission.id, true);
    service.assignRole(100, 300, settingsOnlyRole.id);
    assert.equal(service.canAccessSettingsMenu(300), true);
    assert.equal(service.canAccessTimeZoneMenu(300), false);
    assert.equal(service.canAccessLanguageMenu(300), true);
    assert.equal(service.setLanguage(300, "en"), "en");

    const languagePermissionId = service
      .listPermissions(100, PERMISSIONS.MENU_ROLES)
      .find((permission) => permission.name === PERMISSIONS.MENU_LANGUAGE)?.id;
    assert.ok(languagePermissionId);
    repository.setRolePermissionById(settingsOnlyRole.id, languagePermissionId, true);
    assert.equal(service.canAccessLanguageMenu(300), true);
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
