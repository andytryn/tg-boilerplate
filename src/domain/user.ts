export const USER_STATUSES = ["pending", "verified", "rejected", "blocked"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface User {
  telegramId: number;
  username: string | null;
  firstName: string;
  lastName: string | null;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PendingRequest extends User {
  requestedAt: string | null;
}

export type ModerationAction =
  | "verify"
  | "reject"
  | "unverify"
  | "block"
  | "unblock"
  | "delete_request";
export type AuditAction = ModerationAction | "role_grant" | "role_revoke";

export const PERMISSIONS = {
  VERIFICATION_READ: "verification:read",
  VERIFICATION_VERIFY: "verification:verify",
  VERIFICATION_REJECT: "verification:reject",
  USERS_BLOCK: "users:block",
  ROLES_MANAGE: "roles:manage",
  MENU_SETTINGS_PANEL: "settings:panel",
  MENU_TIMEZONE: "settings:timezone",
  MENU_LANGUAGE: "settings:language",
  MENU_ADMIN_PANEL: "admin:panel",
  MENU_USERS: "admin:users",
  MENU_ROLES: "admin:roles",
  MENU_PERMISSIONS: "admin:permissions",
  MENU_BOT_SETTINGS: "admin:bot",
  BOT_RESTART: "bot:restart",
  BOT_SHUTDOWN: "bot:shutdown",
} as const;

export type Permission = string;

export interface PermissionDefinition {
  id: number;
  name: string;
  description: string;
}

export interface RoleDefinition {
  id: number;
  name: string;
  description: string;
  permissions: string[];
}

export type Language = "id" | "en";
