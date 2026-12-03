import {
  type Language,
  PERMISSIONS,
  type Permission,
  type PermissionDefinition,
  type RoleDefinition,
} from "../domain/user.js";
import type { UserRepository } from "./ports/user-repository.js";
import { UserAccessService } from "./user-access-service.js";
import { type UserCatalogAuthorization, UserCatalogService } from "./user-catalog-service.js";

export class UserService extends UserAccessService implements UserCatalogAuthorization {
  private readonly catalog: UserCatalogService;

  constructor(repository: UserRepository, superAdminTelegramId: number) {
    super(repository, superAdminTelegramId);
    this.catalog = new UserCatalogService(repository, this);
  }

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
      .filter(
        (user) =>
          this.canAccessUserList(user.telegramId, "pending") &&
          this.canAccessUserDetail(user.telegramId),
      )
      .map((user) => user.telegramId);
  }

  getTimeZone(telegramId: number): string {
    return this.repository.getTimeZone(telegramId);
  }

  setTimeZone(actorTelegramId: number, timeZone: string): string {
    if (!this.hasVerifiedAccess(actorTelegramId)) {
      throw new Error("Only verified users can change settings.");
    }
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_SETTINGS_PANEL);
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_TIMEZONE);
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

  setLanguage(actorTelegramId: number, language: Language): Language {
    if (!this.hasVerifiedAccess(actorTelegramId)) {
      throw new Error("Only verified users can change settings.");
    }
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_SETTINGS_PANEL);
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_LANGUAGE);
    if (language !== "id" && language !== "en") throw new Error("Unsupported language.");
    this.repository.setLanguage(actorTelegramId, language);
    return language;
  }

  listRoles(
    actorTelegramId: number,
    menuPermission: Permission = PERMISSIONS.MENU_ROLES,
  ): RoleDefinition[] {
    return this.catalog.listRoles(actorTelegramId, menuPermission);
  }

  findRole(
    actorTelegramId: number,
    roleId: number,
    menuPermission: Permission = PERMISSIONS.MENU_ROLES,
  ): RoleDefinition | null {
    return this.catalog.findRole(actorTelegramId, roleId, menuPermission);
  }

  createRole(actorTelegramId: number, name: string, description: string): RoleDefinition {
    return this.catalog.createRole(actorTelegramId, name, description);
  }

  updateRole(
    actorTelegramId: number,
    roleId: number,
    name: string,
    description: string,
  ): RoleDefinition {
    return this.catalog.updateRole(actorTelegramId, roleId, name, description);
  }

  deleteRole(actorTelegramId: number, roleId: number): void {
    this.catalog.deleteRole(actorTelegramId, roleId);
  }

  countRoleMembers(
    actorTelegramId: number,
    roleId: number,
    menuPermission: Permission = PERMISSIONS.MENU_ROLES,
  ): number {
    return this.catalog.countRoleMembers(actorTelegramId, roleId, menuPermission);
  }

  listPermissions(
    actorTelegramId: number,
    menuPermission: Permission = PERMISSIONS.MENU_PERMISSIONS,
  ): PermissionDefinition[] {
    return this.catalog.listPermissions(actorTelegramId, menuPermission);
  }

  findPermission(
    actorTelegramId: number,
    permissionId: number,
    menuPermission: Permission = PERMISSIONS.MENU_PERMISSIONS,
  ): PermissionDefinition | null {
    return this.catalog.findPermission(actorTelegramId, permissionId, menuPermission);
  }

  createPermission(
    actorTelegramId: number,
    name: string,
    description: string,
  ): PermissionDefinition {
    return this.catalog.createPermission(actorTelegramId, name, description);
  }

  updatePermission(
    actorTelegramId: number,
    permissionId: number,
    name: string,
    description: string,
  ): PermissionDefinition {
    return this.catalog.updatePermission(actorTelegramId, permissionId, name, description);
  }

  deletePermission(actorTelegramId: number, permissionId: number): void {
    this.catalog.deletePermission(actorTelegramId, permissionId);
  }

  setRolePermissionById(
    actorTelegramId: number,
    roleId: number,
    permissionId: number,
    enabled: boolean,
  ): void {
    this.catalog.setRolePermissionById(actorTelegramId, roleId, permissionId, enabled);
  }

  assignRole(actorTelegramId: number, targetTelegramId: number, roleId: number): void {
    this.catalog.assignRole(actorTelegramId, targetTelegramId, roleId);
  }

  listAssignedRoles(actorTelegramId: number, targetTelegramId: number): number[] {
    return this.catalog.listAssignedRoles(actorTelegramId, targetTelegramId);
  }

  getLanguage(telegramId: number): Language {
    return this.repository.getLanguage(telegramId);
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
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_ADMIN_PANEL);
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_USERS);
    this.requireUserDetailAccess(actorTelegramId);
    this.requirePermission(actorTelegramId, permissionByAction[action]);
    if (actorTelegramId === targetTelegramId) {
      throw new Error("Administrators cannot moderate their own account.");
    }
    if (targetTelegramId === this.superAdminTelegramId) {
      throw new Error("The configured super administrator cannot be moderated.");
    }
    const target = this.repository.findByTelegramId(targetTelegramId);
    if (!target) return null;
    this.requireUserListAccess(actorTelegramId, target.status);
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
      if (result.status !== "verified") {
        for (const roleId of this.repository.listUserRoles(targetTelegramId)) {
          const role = this.repository.findRoleById(roleId);
          if (!role || role.name === "users") continue;
          this.repository.setUserRole(targetTelegramId, roleId, false);
          this.repository.addRoleAuditEntry(
            actorTelegramId,
            targetTelegramId,
            "role_revoke",
            role.name,
          );
        }
      }
    }
    return result;
  }

  isTrustedAdmin(telegramId: number): boolean {
    return this.hasPermission(telegramId, PERMISSIONS.VERIFICATION_READ);
  }
}
