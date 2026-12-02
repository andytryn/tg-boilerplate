import type {
  AuditAction,
  Language,
  PendingRequest,
  Permission,
  PermissionDefinition,
  RoleDefinition,
  User,
  UserStatus,
} from "../../domain/user.js";

export interface UserRepository {
  findByTelegramId(telegramId: number): User | null;
  listUsersWithPermissions(permissions: Permission[]): User[];
  hasPermission(telegramId: number, permission: Permission): boolean;
  isModerator(telegramId: number): boolean;
  setModerator(telegramId: number, enabled: boolean): void;
  listRoles(): RoleDefinition[];
  findRoleById(roleId: number): RoleDefinition | null;
  createRole(name: string, description: string): RoleDefinition;
  updateRole(roleId: number, name: string, description: string): RoleDefinition;
  deleteRole(roleId: number): boolean;
  countRoleMembers(roleName: string): number;
  countRoleAssignments(roleId: number): number;
  listPermissions(): PermissionDefinition[];
  findPermissionById(permissionId: number): PermissionDefinition | null;
  createPermission(name: string, description: string): PermissionDefinition;
  updatePermission(permissionId: number, name: string, description: string): PermissionDefinition;
  deletePermission(permissionId: number): boolean;
  setRolePermission(roleName: string, permission: Permission, enabled: boolean): void;
  setRolePermissionById(roleId: number, permissionId: number, enabled: boolean): void;
  listUserRoles(telegramId: number): number[];
  setUserRole(telegramId: number, roleId: number, enabled: boolean): void;
  getLanguage(telegramId: number): Language;
  setLanguage(telegramId: number, language: Language): void;
  register(input: {
    telegramId: number;
    username: string | null;
    firstName: string;
    lastName: string | null;
  }): User;
  bootstrapSuperAdmin(input: {
    telegramId: number;
    username: string | null;
    firstName: string;
    lastName: string | null;
  }): User;
  setStatus(telegramId: number, status: UserStatus): User | null;
  hasPendingVerificationRequest(telegramId: number): boolean;
  deletePendingVerificationRequest(telegramId: number): boolean;
  listUsers(status: UserStatus, offset: number, limit: number): User[];
  countUsers(status: UserStatus): number;
  listPendingRequests(offset: number, limit: number): PendingRequest[];
  countPendingRequests(): number;
  getTimeZone(telegramId: number): string;
  setTimeZone(telegramId: number, timeZone: string): void;
  addAuditEntry(actorTelegramId: number, targetTelegramId: number, action: AuditAction): void;
  addRoleAuditEntry(
    actorTelegramId: number,
    targetTelegramId: number,
    action: "role_grant" | "role_revoke",
    roleName: string,
  ): void;
}
