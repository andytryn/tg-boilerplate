import {
  PERMISSIONS,
  type Permission,
  type PermissionDefinition,
  type RoleDefinition,
  type UserStatus,
} from "../domain/user.js";
import type { UserRepository } from "./ports/user-repository.js";

export interface UserCatalogAuthorization {
  isSuperAdmin(telegramId: number): boolean;
  requirePermission(telegramId: number, permission: Permission): void;
  requireUserListAccess(telegramId: number, status: UserStatus): void;
  requireUserRoleAssignmentAccess(telegramId: number): void;
}

export class UserCatalogService {
  constructor(
    private readonly repository: UserRepository,
    private readonly authorization: UserCatalogAuthorization,
  ) {}

  private requireRoleManager(
    actorTelegramId: number,
    menuPermission: Permission = PERMISSIONS.MENU_ROLES,
    detailPermission?: Permission,
    inputPermission?: Permission,
  ): void {
    this.authorization.requirePermission(actorTelegramId, PERMISSIONS.MENU_ADMIN_PANEL);
    this.authorization.requirePermission(actorTelegramId, menuPermission);
    if (detailPermission) this.authorization.requirePermission(actorTelegramId, detailPermission);
    if (inputPermission) this.authorization.requirePermission(actorTelegramId, inputPermission);
    this.authorization.requirePermission(actorTelegramId, PERMISSIONS.ROLES_MANAGE);
    if (!this.authorization.isSuperAdmin(actorTelegramId)) {
      throw new Error("Only the configured super administrator can manage roles and permissions.");
    }
  }

  listRoles(
    actorTelegramId: number,
    menuPermission: Permission = PERMISSIONS.MENU_ROLES,
  ): RoleDefinition[] {
    if (menuPermission !== PERMISSIONS.MENU_ROLES && menuPermission !== PERMISSIONS.MENU_USERS) {
      throw new Error("Invalid role catalog access.");
    }
    this.requireRoleManager(actorTelegramId, menuPermission);
    if (menuPermission === PERMISSIONS.MENU_USERS) {
      this.authorization.requireUserListAccess(actorTelegramId, "verified");
      this.authorization.requireUserRoleAssignmentAccess(actorTelegramId);
    }
    return this.repository.listRoles();
  }

  findRole(
    actorTelegramId: number,
    roleId: number,
    menuPermission: Permission = PERMISSIONS.MENU_ROLES,
  ): RoleDefinition | null {
    if (
      menuPermission !== PERMISSIONS.MENU_ROLES &&
      menuPermission !== PERMISSIONS.MENU_USERS &&
      menuPermission !== PERMISSIONS.MENU_ROLE_DETAIL
    ) {
      throw new Error("Invalid role catalog access.");
    }
    this.requireRoleManager(
      actorTelegramId,
      menuPermission === PERMISSIONS.MENU_ROLE_DETAIL ? PERMISSIONS.MENU_ROLES : menuPermission,
      menuPermission === PERMISSIONS.MENU_ROLE_DETAIL ? PERMISSIONS.MENU_ROLE_DETAIL : undefined,
    );
    if (menuPermission === PERMISSIONS.MENU_USERS) {
      this.authorization.requireUserListAccess(actorTelegramId, "verified");
      this.authorization.requireUserRoleAssignmentAccess(actorTelegramId);
    }
    return this.repository.findRoleById(roleId);
  }

  createRole(actorTelegramId: number, name: string, description: string): RoleDefinition {
    this.requireRoleManager(
      actorTelegramId,
      PERMISSIONS.MENU_ROLES,
      undefined,
      PERMISSIONS.MENU_ROLE_INPUT,
    );
    const normalizedName = this.validateCatalogName(name, "role");
    const normalizedDescription = this.validateDescription(description);
    return this.repository.createRole(normalizedName, normalizedDescription);
  }

  updateRole(
    actorTelegramId: number,
    roleId: number,
    name: string,
    description: string,
  ): RoleDefinition {
    this.requireRoleManager(
      actorTelegramId,
      PERMISSIONS.MENU_ROLES,
      PERMISSIONS.MENU_ROLE_DETAIL,
      PERMISSIONS.MENU_ROLE_INPUT,
    );
    const current = this.repository.findRoleById(roleId);
    if (!current) throw new Error("Role not found.");
    if (current.name === "super_admin" || current.name === "users") {
      throw new Error(`The ${current.name} role cannot be renamed or edited.`);
    }
    if (this.repository.countRoleAssignments(roleId) > 0 && current.name !== name.trim()) {
      throw new Error("Assigned roles cannot be renamed while users have them.");
    }
    const normalizedName = this.validateCatalogName(name, "role");
    const normalizedDescription = this.validateDescription(description);
    return this.repository.updateRole(roleId, normalizedName, normalizedDescription);
  }

  deleteRole(actorTelegramId: number, roleId: number): void {
    this.requireRoleManager(
      actorTelegramId,
      PERMISSIONS.MENU_ROLES,
      PERMISSIONS.MENU_ROLE_DETAIL,
      PERMISSIONS.MENU_ROLE_INPUT,
    );
    const role = this.repository.findRoleById(roleId);
    if (!role) throw new Error("Role not found.");
    if (role.name === "super_admin" || role.name === "users") {
      throw new Error(`The ${role.name} role cannot be deleted.`);
    }
    if (this.repository.countRoleAssignments(roleId) > 0) {
      throw new Error("Remove this role from all users before deleting it.");
    }
    if (!this.repository.deleteRole(roleId)) throw new Error("Role could not be deleted.");
  }

  countRoleMembers(
    actorTelegramId: number,
    roleId: number,
    menuPermission: Permission = PERMISSIONS.MENU_ROLES,
  ): number {
    if (
      menuPermission !== PERMISSIONS.MENU_ROLES &&
      menuPermission !== PERMISSIONS.MENU_USERS &&
      menuPermission !== PERMISSIONS.MENU_ROLE_DETAIL
    ) {
      throw new Error("Invalid role catalog access.");
    }
    this.requireRoleManager(
      actorTelegramId,
      menuPermission === PERMISSIONS.MENU_ROLE_DETAIL ? PERMISSIONS.MENU_ROLES : menuPermission,
      menuPermission === PERMISSIONS.MENU_ROLE_DETAIL ? PERMISSIONS.MENU_ROLE_DETAIL : undefined,
    );
    if (menuPermission === PERMISSIONS.MENU_USERS) {
      this.authorization.requireUserListAccess(actorTelegramId, "verified");
      this.authorization.requireUserRoleAssignmentAccess(actorTelegramId);
    }
    return this.repository.countRoleMembers(roleId);
  }

  listPermissions(
    actorTelegramId: number,
    menuPermission: Permission = PERMISSIONS.MENU_PERMISSIONS,
  ): PermissionDefinition[] {
    if (
      menuPermission !== PERMISSIONS.MENU_ROLES &&
      menuPermission !== PERMISSIONS.MENU_PERMISSIONS &&
      menuPermission !== PERMISSIONS.MENU_USERS &&
      menuPermission !== PERMISSIONS.MENU_ROLE_DETAIL &&
      menuPermission !== PERMISSIONS.MENU_PERMISSION_DETAIL
    ) {
      throw new Error("Invalid permission catalog access.");
    }
    const isDetail =
      menuPermission === PERMISSIONS.MENU_ROLE_DETAIL ||
      menuPermission === PERMISSIONS.MENU_PERMISSION_DETAIL;
    const parentPermission =
      menuPermission === PERMISSIONS.MENU_ROLE_DETAIL
        ? PERMISSIONS.MENU_ROLES
        : menuPermission === PERMISSIONS.MENU_PERMISSION_DETAIL
          ? PERMISSIONS.MENU_PERMISSIONS
          : menuPermission;
    this.requireRoleManager(
      actorTelegramId,
      parentPermission,
      isDetail ? menuPermission : undefined,
    );
    if (menuPermission === PERMISSIONS.MENU_USERS) {
      this.authorization.requireUserListAccess(actorTelegramId, "verified");
      this.authorization.requireUserRoleAssignmentAccess(actorTelegramId);
    }
    return this.repository.listPermissions();
  }

  findPermission(
    actorTelegramId: number,
    permissionId: number,
    menuPermission: Permission = PERMISSIONS.MENU_PERMISSIONS,
  ): PermissionDefinition | null {
    if (
      menuPermission !== PERMISSIONS.MENU_ROLES &&
      menuPermission !== PERMISSIONS.MENU_PERMISSIONS &&
      menuPermission !== PERMISSIONS.MENU_USERS &&
      menuPermission !== PERMISSIONS.MENU_ROLE_DETAIL &&
      menuPermission !== PERMISSIONS.MENU_PERMISSION_DETAIL
    ) {
      throw new Error("Invalid permission catalog access.");
    }
    const isDetail =
      menuPermission === PERMISSIONS.MENU_ROLE_DETAIL ||
      menuPermission === PERMISSIONS.MENU_PERMISSION_DETAIL;
    const parentPermission =
      menuPermission === PERMISSIONS.MENU_ROLE_DETAIL
        ? PERMISSIONS.MENU_ROLES
        : menuPermission === PERMISSIONS.MENU_PERMISSION_DETAIL
          ? PERMISSIONS.MENU_PERMISSIONS
          : menuPermission;
    this.requireRoleManager(
      actorTelegramId,
      parentPermission,
      isDetail ? menuPermission : undefined,
    );
    if (menuPermission === PERMISSIONS.MENU_USERS) {
      this.authorization.requireUserListAccess(actorTelegramId, "verified");
      this.authorization.requireUserRoleAssignmentAccess(actorTelegramId);
    }
    return this.repository.findPermissionById(permissionId);
  }

  createPermission(
    actorTelegramId: number,
    name: string,
    description: string,
  ): PermissionDefinition {
    this.requireRoleManager(
      actorTelegramId,
      PERMISSIONS.MENU_PERMISSIONS,
      undefined,
      PERMISSIONS.MENU_PERMISSION_INPUT,
    );
    const normalizedName = this.validateCatalogName(name, "permission");
    const normalizedDescription = this.validateDescription(description);
    return this.repository.createPermission(normalizedName, normalizedDescription);
  }

  updatePermission(
    actorTelegramId: number,
    permissionId: number,
    name: string,
    description: string,
  ): PermissionDefinition {
    this.requireRoleManager(
      actorTelegramId,
      PERMISSIONS.MENU_PERMISSIONS,
      PERMISSIONS.MENU_PERMISSION_DETAIL,
      PERMISSIONS.MENU_PERMISSION_INPUT,
    );
    const current = this.repository.findPermissionById(permissionId);
    if (!current) throw new Error("Permission not found.");
    if ((Object.values(PERMISSIONS) as string[]).includes(current.name)) {
      throw new Error("Built-in permissions cannot be renamed or edited.");
    }
    const normalizedName = this.validateCatalogName(name, "permission");
    const normalizedDescription = this.validateDescription(description);
    return this.repository.updatePermission(permissionId, normalizedName, normalizedDescription);
  }

  deletePermission(actorTelegramId: number, permissionId: number): void {
    this.requireRoleManager(
      actorTelegramId,
      PERMISSIONS.MENU_PERMISSIONS,
      PERMISSIONS.MENU_PERMISSION_DETAIL,
      PERMISSIONS.MENU_PERMISSION_INPUT,
    );
    const permission = this.repository.findPermissionById(permissionId);
    if (!permission) throw new Error("Permission not found.");
    if ((Object.values(PERMISSIONS) as string[]).includes(permission.name)) {
      throw new Error("Built-in permissions cannot be deleted.");
    }
    if (!this.repository.deletePermission(permissionId)) {
      throw new Error("Permission could not be deleted.");
    }
  }

  setRolePermissionById(
    actorTelegramId: number,
    roleId: number,
    permissionId: number,
    enabled: boolean,
  ): void {
    this.requireRoleManager(actorTelegramId, PERMISSIONS.MENU_ROLES, PERMISSIONS.MENU_ROLE_DETAIL);
    const role = this.repository.findRoleById(roleId);
    if (!role) throw new Error("Role not found.");
    if (role.name === "super_admin" || role.name === "users") {
      throw new Error(`The ${role.name} role permissions cannot be changed.`);
    }
    const permission = this.repository.findPermissionById(permissionId);
    if (!permission) throw new Error("Permission not found.");
    if (permission.name === PERMISSIONS.ROLES_MANAGE && enabled) {
      throw new Error("Role management is restricted to the configured super administrator.");
    }
    this.repository.setRolePermissionById(roleId, permissionId, enabled);
  }

  assignRole(actorTelegramId: number, targetTelegramId: number, roleId: number): void {
    this.requireRoleManager(actorTelegramId, PERMISSIONS.MENU_USERS);
    this.authorization.requireUserListAccess(actorTelegramId, "verified");
    this.authorization.requireUserRoleAssignmentAccess(actorTelegramId);
    this.authorization.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    const role = this.repository.findRoleById(roleId);
    if (!role) throw new Error("Role not found.");
    if (role.name === "super_admin") {
      throw new Error("The super_admin role is assigned only through configured bootstrap.");
    }
    if (role.name === "users") {
      throw new Error("The default users role is assigned automatically during registration.");
    }
    if (this.authorization.isSuperAdmin(targetTelegramId) || actorTelegramId === targetTelegramId) {
      throw new Error("The configured super administrator cannot change this role assignment.");
    }
    const target = this.repository.findByTelegramId(targetTelegramId);
    if (target?.status !== "verified") {
      throw new Error("Only verified accounts can receive a role.");
    }
    const currentRoles = this.repository.listUserRoles(targetTelegramId);
    const enabled = !currentRoles.includes(roleId);
    if (
      enabled &&
      role.permissions.some(
        (permission) =>
          permission === PERMISSIONS.VERIFICATION_READ ||
          permission === PERMISSIONS.VERIFICATION_VERIFY ||
          permission === PERMISSIONS.VERIFICATION_REJECT ||
          permission === PERMISSIONS.USERS_BLOCK ||
          permission === PERMISSIONS.MENU_USERS,
      ) &&
      !role.permissions.includes(PERMISSIONS.VERIFICATION_READ)
    ) {
      throw new Error("Assign a role with Admin Panel access before assigning this role.");
    }
    this.repository.setUserRole(targetTelegramId, roleId, enabled);
    if (enabled) {
      for (const previousRoleId of currentRoles) {
        const previousRole = this.repository.findRoleById(previousRoleId);
        if (previousRole && previousRole.name !== "users") {
          this.repository.addRoleAuditEntry(
            actorTelegramId,
            targetTelegramId,
            "role_revoke",
            previousRole.name,
          );
        }
      }
    }
    this.repository.addRoleAuditEntry(
      actorTelegramId,
      targetTelegramId,
      enabled ? "role_grant" : "role_revoke",
      role.name,
    );
  }

  listAssignedRoles(actorTelegramId: number, targetTelegramId: number): number[] {
    this.requireRoleManager(actorTelegramId, PERMISSIONS.MENU_USERS);
    this.authorization.requireUserListAccess(actorTelegramId, "verified");
    this.authorization.requireUserRoleAssignmentAccess(actorTelegramId);
    this.authorization.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    return this.repository.listUserRoles(targetTelegramId);
  }

  private validateCatalogName(value: string, label: string): string {
    const normalized = value.trim();
    if (!/^[a-z][a-z0-9:_-]{1,63}$/.test(normalized)) {
      throw new Error(`Invalid ${label} name. Use 2-64 lowercase letters, digits, :, _ or -.`);
    }
    return normalized;
  }

  private validateDescription(value: string): string {
    const normalized = value.trim();
    if (!normalized || normalized.length > 200) {
      throw new Error("Description must contain between 1 and 200 characters.");
    }
    return normalized;
  }
}
