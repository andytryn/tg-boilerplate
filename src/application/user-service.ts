import {
  type Language,
  PERMISSIONS,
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
      .filter(
        (user) =>
          this.canAccessUserList(user.telegramId, "pending") &&
          this.canAccessUserDetail(user.telegramId),
      )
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

  requireBotAction(telegramId: number, action: "restart" | "shutdown"): void {
    this.requirePermission(telegramId, PERMISSIONS.MENU_ADMIN_PANEL);
    this.requirePermission(telegramId, PERMISSIONS.MENU_BOT_SETTINGS);
    this.requirePermission(
      telegramId,
      action === "restart" ? PERMISSIONS.BOT_RESTART : PERMISSIONS.BOT_SHUTDOWN,
    );
  }

  hasVerifiedAccess(telegramId: number): boolean {
    return this.repository.findByTelegramId(telegramId)?.status === "verified";
  }

  canAccessSettingsMenu(telegramId: number): boolean {
    return this.hasPermission(telegramId, PERMISSIONS.MENU_SETTINGS_PANEL);
  }

  canAccessTimeZoneMenu(telegramId: number): boolean {
    return (
      this.canAccessSettingsMenu(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_TIMEZONE)
    );
  }

  canAccessLanguageMenu(telegramId: number): boolean {
    return (
      this.canAccessSettingsMenu(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_LANGUAGE)
    );
  }

  canAccessAdminPanel(telegramId: number): boolean {
    return this.hasPermission(telegramId, PERMISSIONS.MENU_ADMIN_PANEL);
  }

  canAccessBotMenu(telegramId: number): boolean {
    return (
      this.canAccessAdminPanel(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_BOT_SETTINGS) &&
      (this.canRestartBot(telegramId) || this.canShutdownBot(telegramId))
    );
  }

  canRestartBot(telegramId: number): boolean {
    return (
      this.canAccessAdminPanel(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.BOT_RESTART)
    );
  }

  canShutdownBot(telegramId: number): boolean {
    return (
      this.canAccessAdminPanel(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.BOT_SHUTDOWN)
    );
  }

  canAccessUserMenu(telegramId: number): boolean {
    return (
      this.hasPermission(telegramId, PERMISSIONS.MENU_ADMIN_PANEL) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_USERS) &&
      this.hasPermission(telegramId, PERMISSIONS.VERIFICATION_READ)
    );
  }

  canAccessUserList(telegramId: number, status: UserStatus): boolean {
    const permissionByStatus: Record<UserStatus, Permission> = {
      verified: PERMISSIONS.MENU_USERS_ACTIVE,
      pending: PERMISSIONS.MENU_USERS_PENDING,
      rejected: PERMISSIONS.MENU_USERS_REJECTED,
      blocked: PERMISSIONS.MENU_USERS_BLOCKED,
    };
    return (
      this.canAccessUserMenu(telegramId) &&
      this.hasPermission(telegramId, permissionByStatus[status])
    );
  }

  canAccessUserDetail(telegramId: number): boolean {
    return (
      this.canAccessUserMenu(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_USER_DETAIL)
    );
  }

  canAssignUserRoles(telegramId: number): boolean {
    return (
      this.isSuperAdmin(telegramId) &&
      this.canAccessUserList(telegramId, "verified") &&
      this.canAccessUserDetail(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_USER_ROLE_ASSIGNMENT)
    );
  }

  canAccessRoleMenu(telegramId: number): boolean {
    return (
      this.isSuperAdmin(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_ADMIN_PANEL) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_ROLES)
    );
  }

  canAccessRoleDetail(telegramId: number): boolean {
    return (
      this.canAccessRoleMenu(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_ROLE_DETAIL)
    );
  }

  canAccessPermissionMenu(telegramId: number): boolean {
    return (
      this.isSuperAdmin(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_ADMIN_PANEL) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_PERMISSIONS)
    );
  }

  canAccessPermissionDetail(telegramId: number): boolean {
    return (
      this.canAccessPermissionMenu(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_PERMISSION_DETAIL)
    );
  }

  listUsers(actorTelegramId: number, status: UserStatus, offset: number, limit: number) {
    this.requireUserListAccess(actorTelegramId, status);
    return this.repository.listUsers(status, offset, limit);
  }

  countUsers(actorTelegramId: number, status: UserStatus): number {
    this.requireUserListAccess(actorTelegramId, status);
    return this.repository.countUsers(status);
  }

  listPendingRequests(actorTelegramId: number, offset: number, limit: number) {
    this.requireUserListAccess(actorTelegramId, "pending");
    return this.repository.listPendingRequests(offset, limit);
  }

  countPendingRequests(actorTelegramId: number): number {
    this.requireUserListAccess(actorTelegramId, "pending");
    return this.repository.countPendingRequests();
  }

  private requireUserListAccess(actorTelegramId: number, status: UserStatus): void {
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_ADMIN_PANEL);
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_USERS);
    this.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    const permissionByStatus: Record<UserStatus, Permission> = {
      verified: PERMISSIONS.MENU_USERS_ACTIVE,
      pending: PERMISSIONS.MENU_USERS_PENDING,
      rejected: PERMISSIONS.MENU_USERS_REJECTED,
      blocked: PERMISSIONS.MENU_USERS_BLOCKED,
    };
    this.requirePermission(actorTelegramId, permissionByStatus[status]);
  }

  requireUserDetailAccess(actorTelegramId: number): void {
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_ADMIN_PANEL);
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_USERS);
    this.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_USER_DETAIL);
  }

  requireUserRoleAssignmentAccess(actorTelegramId: number): void {
    this.requireUserDetailAccess(actorTelegramId);
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_USER_ROLE_ASSIGNMENT);
    if (!this.isSuperAdmin(actorTelegramId)) {
      throw new Error("Only the configured super administrator can assign user roles.");
    }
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

  private requireRoleManager(
    actorTelegramId: number,
    menuPermission: Permission = PERMISSIONS.MENU_ROLES,
    detailPermission?: Permission,
    inputPermission?: Permission,
  ): void {
    this.requirePermission(actorTelegramId, PERMISSIONS.MENU_ADMIN_PANEL);
    this.requirePermission(actorTelegramId, menuPermission);
    if (detailPermission) this.requirePermission(actorTelegramId, detailPermission);
    if (inputPermission) this.requirePermission(actorTelegramId, inputPermission);
    this.requirePermission(actorTelegramId, PERMISSIONS.ROLES_MANAGE);
    if (!this.isSuperAdmin(actorTelegramId)) {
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
      this.requireUserListAccess(actorTelegramId, "verified");
      this.requireUserRoleAssignmentAccess(actorTelegramId);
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
      this.requireUserListAccess(actorTelegramId, "verified");
      this.requireUserRoleAssignmentAccess(actorTelegramId);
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
      this.requireUserListAccess(actorTelegramId, "verified");
      this.requireUserRoleAssignmentAccess(actorTelegramId);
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
      this.requireUserListAccess(actorTelegramId, "verified");
      this.requireUserRoleAssignmentAccess(actorTelegramId);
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
      this.requireUserListAccess(actorTelegramId, "verified");
      this.requireUserRoleAssignmentAccess(actorTelegramId);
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
    this.requireUserListAccess(actorTelegramId, "verified");
    this.requireUserRoleAssignmentAccess(actorTelegramId);
    this.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    const role = this.repository.findRoleById(roleId);
    if (!role) throw new Error("Role not found.");
    if (role.name === "super_admin") {
      throw new Error("The super_admin role is assigned only through configured bootstrap.");
    }
    if (role.name === "users") {
      throw new Error("The default users role is assigned automatically during registration.");
    }
    if (targetTelegramId === this.superAdminTelegramId || actorTelegramId === targetTelegramId) {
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
      )
    ) {
      const assignedRoleIds = this.repository.listUserRoles(targetTelegramId);
      const hasPanelAccess = this.repository
        .listRoles()
        .some(
          (assignedRole) =>
            assignedRoleIds.includes(assignedRole.id) &&
            assignedRole.permissions.includes(PERMISSIONS.VERIFICATION_READ),
        );
      if (!hasPanelAccess && !role.permissions.includes(PERMISSIONS.VERIFICATION_READ)) {
        throw new Error("Assign a role with Admin Panel access before assigning this role.");
      }
    }
    this.repository.setUserRole(targetTelegramId, roleId, enabled);
    this.repository.addRoleAuditEntry(
      actorTelegramId,
      targetTelegramId,
      enabled ? "role_grant" : "role_revoke",
      role.name,
    );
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

  getLanguage(telegramId: number): Language {
    return this.repository.getLanguage(telegramId);
  }

  listAssignedRoles(actorTelegramId: number, targetTelegramId: number): number[] {
    this.requireRoleManager(actorTelegramId, PERMISSIONS.MENU_USERS);
    this.requireUserListAccess(actorTelegramId, "verified");
    this.requireUserRoleAssignmentAccess(actorTelegramId);
    this.requirePermission(actorTelegramId, PERMISSIONS.VERIFICATION_READ);
    return this.repository.listUserRoles(targetTelegramId);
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
