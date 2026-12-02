import {
  PERMISSIONS,
  type Language,
  type Permission,
  type PermissionDefinition,
  type RoleDefinition,
  type UserStatus,
} from "../domain/user.js";
import type { UserRepository } from "./ports/user-repository.js";

export class UserService {
  constructor(
    private readonly repository: UserRepository,
    private readonly superAdminTelegramId: number,
  ) {}

  register(input: {
    telegramId: number;
    username: string | null;
    firstName: string;
    lastName: string | null;
  }) {
    if (input.telegramId === this.superAdminTelegramId) {
      return this.repository.bootstrapSuperAdmin(input);
    }
    return this.repository.register(input);
  }

  findByTelegramId(telegramId: number) {
    return this.repository.findByTelegramId(telegramId);
  }

  hasPendingVerificationRequest(telegramId: number): boolean {
    return this.repository.hasPendingVerificationRequest(telegramId);
  }

  listVerificationReviewers(): number[] {
    return this.repository
      .listUsersWithPermissions([
        PERMISSIONS.VERIFICATION_VERIFY,
        PERMISSIONS.VERIFICATION_REJECT,
        PERMISSIONS.USERS_BLOCK,
      ])
      .filter((user) => this.hasPermission(user.telegramId, PERMISSIONS.VERIFICATION_READ))
      .map((user) => user.telegramId);
  }

  isSuperAdmin(telegramId: number): boolean {
    return telegramId === this.superAdminTelegramId;
  }

  hasPermission(telegramId: number, permission: Permission): boolean {
    return (
      this.repository.findByTelegramId(telegramId)?.status === "verified" &&
      this.repository.hasPermission(telegramId, permission)
    );
  }

  requirePermission(telegramId: number, permission: Permission): void {
    if (!this.hasPermission(telegramId, permission)) {
      throw new Error("You do not have permission to perform this action.");
    }
  }

  listUsers(actorTelegramId: number, status: UserStatus, offset: number, limit: number) {
    this.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    return this.repository.listUsers(status, offset, limit);
  }

  countUsers(actorTelegramId: number, status: UserStatus): number {
    this.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    return this.repository.countUsers(status);
  }

  listPendingRequests(actorTelegramId: number, offset: number, limit: number) {
    this.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    return this.repository.listPendingRequests(offset, limit);
  }

  countPendingRequests(actorTelegramId: number): number {
    this.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    return this.repository.countPendingRequests();
  }

  getTimeZone(telegramId: number): string {
    return this.repository.getTimeZone(telegramId);
  }

  listRoles(actorTelegramId: number): RoleDefinition[] {
    this.requirePermission(actorTelegramId, PERMISSIONS.ROLES_MANAGE);
    return this.repository.listRoles();
  }

  listPermissions(actorTelegramId: number): PermissionDefinition[] {
    this.requirePermission(actorTelegramId, PERMISSIONS.ROLES_MANAGE);
    return this.repository.listPermissions();
  }

  countRoleMembers(actorTelegramId: number, roleName: string): number {
    this.requirePermission(actorTelegramId, PERMISSIONS.ROLES_MANAGE);
    return this.repository.countRoleMembers(roleName);
  }

  setRolePermission(
    actorTelegramId: number,
    roleName: string,
    permission: Permission,
    enabled: boolean,
  ): void {
    this.requirePermission(actorTelegramId, PERMISSIONS.ROLES_MANAGE);
    if (!this.isSuperAdmin(actorTelegramId)) {
      throw new Error("Only the configured super administrator can modify role permissions.");
    }
    if (roleName === "super_admin") {
      throw new Error("The super_admin role permissions cannot be changed.");
    }
    if (roleName !== "moderator") throw new Error("Unknown role.");
    if (permission === PERMISSIONS.ROLES_MANAGE) {
      throw new Error("The moderator role cannot be granted role-management permission.");
    }
    this.repository.setRolePermission(roleName, permission, enabled);
  }

  getLanguage(telegramId: number): Language {
    return this.repository.getLanguage(telegramId);
  }

  setLanguage(telegramId: number, language: Language): Language {
    if (this.repository.findByTelegramId(telegramId)?.status !== "verified") {
      throw new Error("Only verified users can change settings.");
    }
    if (language !== "id" && language !== "en") throw new Error("Unsupported language.");
    this.repository.setLanguage(telegramId, language);
    return language;
  }

  setTimeZone(actorTelegramId: number, timeZone: string): string {
    if (this.repository.findByTelegramId(actorTelegramId)?.status !== "verified") {
      throw new Error("Only verified users can change settings.");
    }
    try {
      new Intl.DateTimeFormat("en-US", { timeZone }).format();
      if (!Intl.supportedValuesOf("timeZone").includes(timeZone)) {
        throw new Error("Unsupported time zone.");
      }
    } catch {
      throw new Error("Invalid time zone.");
    }
    this.repository.setTimeZone(actorTelegramId, timeZone);
    return timeZone;
  }

  isModerator(telegramId: number): boolean {
    return this.repository.isModerator(telegramId);
  }

  setModerator(actorTelegramId: number, targetTelegramId: number, enabled: boolean): void {
    this.requirePermission(actorTelegramId, PERMISSIONS.ROLES_MANAGE);
    if (targetTelegramId === this.superAdminTelegramId || actorTelegramId === targetTelegramId) {
      throw new Error(
        "The configured super administrator and your own role cannot be changed here.",
      );
    }
    const target = this.repository.findByTelegramId(targetTelegramId);
    if (target?.status !== "verified") {
      throw new Error("Only verified accounts can receive a moderator role.");
    }
    if (this.repository.isModerator(targetTelegramId) === enabled) {
      throw new Error(enabled ? "User is already a moderator." : "User is not a moderator.");
    }
    this.repository.setModerator(targetTelegramId, enabled);
    this.repository.addAuditEntry(
      actorTelegramId,
      targetTelegramId,
      enabled ? "role_grant" : "role_revoke",
    );
  }

  moderate(
    actorTelegramId: number,
    targetTelegramId: number,
    action: "verify" | "reject" | "unverify" | "block" | "unblock" | "delete_request",
  ) {
    const permissionByAction = {
      verify: PERMISSIONS.VERIFICATION_VERIFY,
      reject: PERMISSIONS.VERIFICATION_REJECT,
      unverify: PERMISSIONS.VERIFICATION_VERIFY,
      block: PERMISSIONS.USERS_BLOCK,
      unblock: PERMISSIONS.USERS_BLOCK,
      delete_request: PERMISSIONS.VERIFICATION_REJECT,
    } as const;
    this.requirePermission(actorTelegramId, permissionByAction[action]);
    if (actorTelegramId === targetTelegramId) {
      throw new Error("Administrators cannot moderate their own account.");
    }
    if (targetTelegramId === this.superAdminTelegramId) {
      throw new Error("The configured super administrator cannot be moderated.");
    }
    const target = this.repository.findByTelegramId(targetTelegramId);
    if (!target) return null;
    const expectedStatus = {
      verify: "pending",
      reject: "pending",
      unverify: "verified",
      unblock: "blocked",
      delete_request: "pending",
    } as const;
    if (action !== "block" && action !== "unblock" && target.status !== expectedStatus[action]) {
      throw new Error(`Cannot ${action} a user with status ${target.status}.`);
    }
    if (action === "block" && target.status === "blocked") {
      throw new Error("User is already blocked.");
    }
    if (action === "unblock" && target.status !== expectedStatus.unblock) {
      throw new Error(`Cannot ${action} a user with status ${target.status}.`);
    }
    if (action === "delete_request") {
      const deleted = this.repository.deletePendingVerificationRequest(targetTelegramId);
      if (!deleted) throw new Error("Pending verification request was not found.");
      this.repository.addAuditEntry(actorTelegramId, targetTelegramId, action);
      return target;
    }
    const nextStatus = {
      verify: "verified",
      reject: "rejected",
      unverify: "pending",
      block: "blocked",
      unblock: "pending",
    } as const;
    const result = this.repository.setStatus(targetTelegramId, nextStatus[action]);
    if (result) {
      this.repository.addAuditEntry(actorTelegramId, targetTelegramId, action);
      if (result.status !== "verified") this.repository.setModerator(targetTelegramId, false);
    }
    return result;
  }

  isTrustedAdmin(telegramId: number): boolean {
    return this.hasPermission(telegramId, PERMISSIONS.VERIFICATION_READ);
  }
}
