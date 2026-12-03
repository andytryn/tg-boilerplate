import type Database from "better-sqlite3";
import type { UserRepository } from "../../application/ports/user-repository.js";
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
import { SqliteRoleRepository } from "./role-repository.js";

interface UserRow {
  telegram_id: number;
  username: string | null;
  first_name: string;
  last_name: string | null;
  status: UserStatus;
  created_at: string;
  updated_at: string;
  requested_at?: string | null;
}

function toUser(row: UserRow | undefined): User | null {
  if (!row) return null;
  return {
    telegramId: row.telegram_id,
    username: row.username,
    firstName: row.first_name,
    lastName: row.last_name,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SqliteUserRepository implements UserRepository {
  private readonly roles: SqliteRoleRepository;

  constructor(private readonly database: Database.Database) {
    this.roles = new SqliteRoleRepository(database);
  }

  findByTelegramId(telegramId: number): User | null {
    const row = this.database
      .prepare("SELECT * FROM users WHERE telegram_id = ?")
      .get(telegramId) as UserRow | undefined;
    return toUser(row);
  }

  listUsersWithPermissions(permissions: Permission[]): User[] {
    if (permissions.length === 0) return [];
    const placeholders = permissions.map(() => "?").join(", ");
    const rows = this.database
      .prepare(
        `SELECT DISTINCT users.* FROM users
         JOIN user_roles USING (telegram_id)
         JOIN role_permissions USING (role_id)
         JOIN permissions ON permissions.id = role_permissions.permission_id
         WHERE users.status = 'verified' AND permissions.name IN (${placeholders})
         ORDER BY users.telegram_id`,
      )
      .all(...permissions) as UserRow[];
    return rows.flatMap((row) => {
      const user = toUser(row);
      return user ? [user] : [];
    });
  }

  hasPermission(telegramId: number, permission: string): boolean {
    const row = this.database
      .prepare(
        `SELECT 1 FROM user_roles
         JOIN role_permissions USING (role_id)
         JOIN permissions ON permissions.id = role_permissions.permission_id
         WHERE user_roles.telegram_id = ? AND permissions.name = ? LIMIT 1`,
      )
      .get(telegramId, permission);
    return Boolean(row);
  }

  listRoles(): RoleDefinition[] {
    return this.roles.listRoles();
  }

  findRoleById(roleId: number): RoleDefinition | null {
    return this.roles.findRoleById(roleId);
  }

  createRole(name: string, description: string): RoleDefinition {
    return this.roles.createRole(name, description);
  }

  updateRole(roleId: number, name: string, description: string): RoleDefinition {
    return this.roles.updateRole(roleId, name, description);
  }

  deleteRole(roleId: number): boolean {
    return this.roles.deleteRole(roleId);
  }

  countRoleMembers(roleId: number): number {
    return this.roles.countRoleMembers(roleId);
  }

  countRoleAssignments(roleId: number): number {
    return this.roles.countRoleAssignments(roleId);
  }

  listPermissions(): PermissionDefinition[] {
    return this.roles.listPermissions();
  }

  findPermissionById(permissionId: number): PermissionDefinition | null {
    return this.roles.findPermissionById(permissionId);
  }

  createPermission(name: string, description: string): PermissionDefinition {
    return this.roles.createPermission(name, description);
  }

  updatePermission(permissionId: number, name: string, description: string): PermissionDefinition {
    return this.roles.updatePermission(permissionId, name, description);
  }

  deletePermission(permissionId: number): boolean {
    return this.roles.deletePermission(permissionId);
  }

  setRolePermissionById(roleId: number, permissionId: number, enabled: boolean): void {
    this.roles.setRolePermissionById(roleId, permissionId, enabled);
  }

  setUserRole(telegramId: number, roleId: number, enabled: boolean): void {
    this.roles.setUserRole(telegramId, roleId, enabled);
  }

  listUserRoles(telegramId: number): number[] {
    return this.roles.listUserRoles(telegramId);
  }

  hasPendingVerificationRequest(telegramId: number): boolean {
    return Boolean(
      this.database
        .prepare("SELECT 1 FROM verification_requests WHERE telegram_id = ? AND status = 'pending'")
        .get(telegramId),
    );
  }

  deletePendingVerificationRequest(telegramId: number): boolean {
    const result = this.database
      .prepare("DELETE FROM verification_requests WHERE telegram_id = ? AND status = 'pending'")
      .run(telegramId);
    return result.changes > 0;
  }

  getLanguage(telegramId: number): Language {
    const row = this.database
      .prepare("SELECT value FROM user_settings WHERE telegram_id = ? AND key = 'language'")
      .get(telegramId) as { value: string } | undefined;
    return row?.value === "en" ? "en" : "id";
  }

  setLanguage(telegramId: number, language: Language): void {
    this.database
      .prepare(
        `INSERT INTO user_settings (telegram_id, key, value) VALUES (?, 'language', ?)
         ON CONFLICT(telegram_id, key) DO UPDATE SET
           value = excluded.value,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
      .run(telegramId, language);
  }

  register(input: {
    telegramId: number;
    username: string | null;
    firstName: string;
    lastName: string | null;
  }): User {
    const now = new Date().toISOString();
    const transaction = this.database.transaction(() => {
      const existing = this.findByTelegramId(input.telegramId);
      if (!existing) {
        this.database
          .prepare(
            `INSERT INTO users
              (telegram_id, username, first_name, last_name, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
          )
          .run(input.telegramId, input.username, input.firstName, input.lastName, now, now);
        this.database
          .prepare("INSERT OR IGNORE INTO verification_requests (telegram_id) VALUES (?)")
          .run(input.telegramId);
      } else {
        if (existing.status === "blocked") {
          this.database
            .prepare(
              `UPDATE users SET username = ?, first_name = ?, last_name = ?, updated_at = ?
               WHERE telegram_id = ?`,
            )
            .run(input.username, input.firstName, input.lastName, now, input.telegramId);
          return;
        }
        this.database
          .prepare(
            `UPDATE users SET username = ?, first_name = ?, last_name = ?, updated_at = ?
             WHERE telegram_id = ?`,
          )
          .run(input.username, input.firstName, input.lastName, now, input.telegramId);
        if (existing.status === "rejected") {
          this.database
            .prepare("UPDATE users SET status = 'pending', updated_at = ? WHERE telegram_id = ?")
            .run(now, input.telegramId);
          this.database
            .prepare("INSERT OR IGNORE INTO verification_requests (telegram_id) VALUES (?)")
            .run(input.telegramId);
        }
        if (existing.status === "pending") {
          this.database
            .prepare("INSERT OR IGNORE INTO verification_requests (telegram_id) VALUES (?)")
            .run(input.telegramId);
        }
      }
      const defaultRole = this.database
        .prepare("SELECT id FROM roles WHERE name = 'users'")
        .get() as { id: number } | undefined;
      if (!defaultRole)
        throw new Error("The default users role is missing from the initial schema.");
      const hasSuperAdminRole = Boolean(
        this.database
          .prepare(
            `SELECT 1 FROM user_roles
             JOIN roles ON roles.id = user_roles.role_id
             WHERE user_roles.telegram_id = ? AND roles.name = 'super_admin'`,
          )
          .get(input.telegramId),
      );
      if (!hasSuperAdminRole) {
        this.database
          .prepare("INSERT OR IGNORE INTO user_roles (telegram_id, role_id) VALUES (?, ?)")
          .run(input.telegramId, defaultRole.id);
      }
    });
    transaction();
    const user = this.findByTelegramId(input.telegramId);
    if (!user) throw new Error("Failed to load registered user.");
    return user;
  }

  bootstrapSuperAdmin(input: {
    telegramId: number;
    username: string | null;
    firstName: string;
    lastName: string | null;
  }): User {
    const now = new Date().toISOString();
    const transaction = this.database.transaction(() => {
      this.database
        .prepare(
          `INSERT INTO users
            (telegram_id, username, first_name, last_name, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'verified', ?, ?)
           ON CONFLICT(telegram_id) DO UPDATE SET
             username = excluded.username,
             first_name = excluded.first_name,
             last_name = excluded.last_name,
             status = 'verified',
             updated_at = excluded.updated_at`,
        )
        .run(input.telegramId, input.username, input.firstName, input.lastName, now, now);
      const role = this.database.prepare("SELECT id FROM roles WHERE name = 'super_admin'").get() as
        | { id: number }
        | undefined;
      if (!role) throw new Error("The super_admin role is missing from the initial schema.");
      this.database.prepare("DELETE FROM user_roles WHERE telegram_id = ?").run(input.telegramId);
      this.database
        .prepare("INSERT OR IGNORE INTO user_roles (telegram_id, role_id) VALUES (?, ?)")
        .run(input.telegramId, role.id);
    });
    transaction();
    const user = this.findByTelegramId(input.telegramId);
    if (!user) throw new Error("Failed to load bootstrapped administrator.");
    return user;
  }

  setStatus(telegramId: number, status: UserStatus): User | null {
    const now = new Date().toISOString();
    const transaction = this.database.transaction(() => {
      this.database
        .prepare("UPDATE users SET status = ?, updated_at = ? WHERE telegram_id = ?")
        .run(status, now, telegramId);
      if (status !== "pending") {
        this.database
          .prepare(
            `UPDATE verification_requests
             SET status = ?, reviewed_at = ?
             WHERE telegram_id = ? AND status = 'pending'`,
          )
          .run(status === "verified" ? "verified" : status, now, telegramId);
      } else {
        this.database
          .prepare("INSERT OR IGNORE INTO verification_requests (telegram_id) VALUES (?)")
          .run(telegramId);
      }
    });
    transaction();
    return this.findByTelegramId(telegramId);
  }

  listUsers(status: UserStatus, offset: number, limit: number): User[] {
    const rows = this.database
      .prepare(
        `SELECT * FROM users WHERE status = ?
         ORDER BY created_at DESC, telegram_id ASC LIMIT ? OFFSET ?`,
      )
      .all(status, limit, offset) as UserRow[];
    return rows.flatMap((row) => {
      const user = toUser(row);
      return user ? [user] : [];
    });
  }

  countUsers(status: UserStatus): number {
    const row = this.database
      .prepare("SELECT COUNT(*) AS count FROM users WHERE status = ?")
      .get(status) as { count: number };
    return row.count;
  }

  listPendingRequests(offset: number, limit: number): PendingRequest[] {
    const rows = this.database
      .prepare(
        `SELECT users.*, verification_requests.requested_at
         FROM verification_requests JOIN users USING (telegram_id)
         WHERE verification_requests.status = 'pending' AND users.status = 'pending'
         ORDER BY verification_requests.requested_at, users.telegram_id
         LIMIT ? OFFSET ?`,
      )
      .all(limit, offset) as UserRow[];
    return rows.flatMap((row) => {
      const user = toUser(row);
      return user ? [{ ...user, requestedAt: row.requested_at ?? null }] : [];
    });
  }

  countPendingRequests(): number {
    const row = this.database
      .prepare(
        `SELECT COUNT(*) AS count FROM verification_requests
         JOIN users USING (telegram_id)
         WHERE verification_requests.status = 'pending' AND users.status = 'pending'`,
      )
      .get() as { count: number };
    return row.count;
  }

  getTimeZone(telegramId: number): string {
    const row = this.database
      .prepare(
        "SELECT value FROM user_settings WHERE telegram_id = ? AND key = 'display_time_zone'",
      )
      .get(telegramId) as { value: string } | undefined;
    return row?.value ?? "Asia/Jakarta";
  }

  setTimeZone(telegramId: number, timeZone: string): void {
    this.database
      .prepare(
        `INSERT INTO user_settings (telegram_id, key, value) VALUES (?, 'display_time_zone', ?)
         ON CONFLICT(telegram_id, key) DO UPDATE SET
           value = excluded.value,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
      .run(telegramId, timeZone);
  }

  addRoleAuditEntry(
    actorTelegramId: number,
    targetTelegramId: number,
    action: "role_grant" | "role_revoke",
    roleName: string,
  ): void {
    this.database
      .prepare(
        "INSERT INTO role_audit_logs (actor_telegram_id, target_telegram_id, action, role_name) VALUES (?, ?, ?, ?)",
      )
      .run(actorTelegramId, targetTelegramId, action, roleName);
  }

  addAuditEntry(actorTelegramId: number, targetTelegramId: number, action: AuditAction): void {
    if (action === "role_grant" || action === "role_revoke") {
      this.database
        .prepare(
          `INSERT INTO role_audit_logs (actor_telegram_id, target_telegram_id, action)
           VALUES (?, ?, ?)`,
        )
        .run(actorTelegramId, targetTelegramId, action);
      return;
    }
    this.database
      .prepare(
        `INSERT INTO audit_logs (actor_telegram_id, target_telegram_id, action)
         VALUES (?, ?, ?)`,
      )
      .run(actorTelegramId, targetTelegramId, action);
  }
}
