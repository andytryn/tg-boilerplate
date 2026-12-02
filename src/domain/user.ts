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
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface PermissionDefinition {
  name: Permission;
  description: string;
}

export interface RoleDefinition {
  name: string;
  description: string;
  permissions: Permission[];
}

export type Language = "id" | "en";
