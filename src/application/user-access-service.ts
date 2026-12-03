import { PERMISSIONS, type Permission, type UserStatus } from "../domain/user.js";
import type { UserRepository } from "./ports/user-repository.js";

export class UserAccessService {
  constructor(
    protected readonly repository: UserRepository,
    protected readonly superAdminTelegramId: number,
  ) {}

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
      this.hasPermission(telegramId, PERMISSIONS.MENU_BOT_SETTINGS) &&
      this.hasPermission(telegramId, PERMISSIONS.BOT_RESTART)
    );
  }

  canShutdownBot(telegramId: number): boolean {
    return (
      this.canAccessAdminPanel(telegramId) &&
      this.hasPermission(telegramId, PERMISSIONS.MENU_BOT_SETTINGS) &&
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

  requireUserListAccess(actorTelegramId: number, status: UserStatus): void {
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
}
