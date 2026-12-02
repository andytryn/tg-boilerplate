import type {
  AuditAction,
  PendingRequest,
  Permission,
  PermissionDefinition,
  RoleDefinition,
  Language,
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
  countRoleMembers(roleName: string): number;
  listPermissions(): PermissionDefinition[];
  setRolePermission(roleName: string, permission: Permission, enabled: boolean): void;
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
}
