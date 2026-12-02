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
  constructor(private readonly database: Database.Database) {}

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
    const rows = this.database
      .prepare(
        `SELECT roles.id, roles.name, roles.description, permissions.name AS permission
         FROM roles LEFT JOIN role_permissions ON role_permissions.role_id = roles.id
         LEFT JOIN permissions ON permissions.id = role_permissions.permission_id
         ORDER BY roles.name, permissions.name`,
      )
      .all() as { id: number; name: string; description: string; permission: string | null }[];
    const roles = new Map<number, RoleDefinition>();
    for (const row of rows) {
      const role = roles.get(row.id) ?? {
        id: row.id,
        name: row.name,
        description: row.description,
        permissions: [],
      };
      if (row.permission) role.permissions.push(row.permission);
      roles.set(row.id, role);
    }
    return [...roles.values()];
  }

  findRoleById(roleId: number): RoleDefinition | null {
    return this.listRoles().find((role) => role.id === roleId) ?? null;
  }

  createRole(name: string, description: string): RoleDefinition {
    const result = this.database
      .prepare("INSERT INTO roles (name, description) VALUES (?, ?)")
      .run(name, description);
    const role = this.findRoleById(Number(result.lastInsertRowid));
    if (!role) throw new Error("Failed to load created role.");
    return role;
  }

  updateRole(roleId: number, name: string, description: string): RoleDefinition {
    const existing = this.database.prepare("SELECT name FROM roles WHERE id = ?").get(roleId) as
      | { name: string }
      | undefined;
    if (!existing) throw new Error("Role not found.");
    if (existing.name === "super_admin" || existing.name === "users") {
      throw new Error(`The ${existing.name} role cannot be renamed or edited.`);
    }
    this.database
      .prepare("UPDATE roles SET name = ?, description = ? WHERE id = ?")
      .run(name, description, roleId);
    const role = this.findRoleById(roleId);
    if (!role) throw new Error("Role not found.");
    return role;
  }

  deleteRole(roleId: number): boolean {
    const transaction = this.database.transaction(() => {
      const role = this.database.prepare("SELECT name FROM roles WHERE id = ?").get(roleId) as
        | { name: string }
        | undefined;
      if (!role) return false;
      if (role.name === "super_admin" || role.name === "users") {
        throw new Error(`The ${role.name} role cannot be deleted.`);
      }
      const assignment = this.database
        .prepare("SELECT 1 FROM user_roles WHERE role_id = ? LIMIT 1")
        .get(roleId);
      if (assignment) {
        throw new Error("Remove this role from all users before deleting it.");
      }
      return this.database.prepare("DELETE FROM roles WHERE id = ?").run(roleId).changes > 0;
    });
    return transaction();
  }

  countRoleMembers(roleId: number): number {
    const row = this.database
      .prepare(
        `SELECT COUNT(*) AS count FROM user_roles
         JOIN users ON users.telegram_id = user_roles.telegram_id
         WHERE user_roles.role_id = ? AND users.status = 'verified'`,
      )
      .get(roleId) as { count: number };
    return row.count;
  }

  countRoleAssignments(roleId: number): number {
    const row = this.database
      .prepare("SELECT COUNT(*) AS count FROM user_roles WHERE role_id = ?")
      .get(roleId) as { count: number };
    return row.count;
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

  listPermissions(): PermissionDefinition[] {
    return this.database
      .prepare("SELECT id, name, description FROM permissions ORDER BY name")
      .all() as PermissionDefinition[];
  }

  findPermissionById(permissionId: number): PermissionDefinition | null {
    return (
      (this.database
        .prepare("SELECT id, name, description FROM permissions WHERE id = ?")
        .get(permissionId) as PermissionDefinition | undefined) ?? null
    );
  }

  createPermission(name: string, description: string): PermissionDefinition {
    const transaction = this.database.transaction(() => {
      const result = this.database
        .prepare("INSERT INTO permissions (name, description) VALUES (?, ?)")
        .run(name, description);
      this.database
        .prepare(
          `INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
           SELECT roles.id, ? FROM roles WHERE roles.name = 'super_admin'`,
        )
        .run(Number(result.lastInsertRowid));
      const permission = this.findPermissionById(Number(result.lastInsertRowid));
      if (!permission) throw new Error("Failed to load created permission.");
      return permission;
    });
    return transaction();
  }

  updatePermission(permissionId: number, name: string, description: string): PermissionDefinition {
    this.database
      .prepare("UPDATE permissions SET name = ?, description = ? WHERE id = ?")
      .run(name, description, permissionId);
    const permission = this.findPermissionById(permissionId);
    if (!permission) throw new Error("Permission not found.");
    return permission;
  }

  deletePermission(permissionId: number): boolean {
    return (
      this.database.prepare("DELETE FROM permissions WHERE id = ?").run(permissionId).changes > 0
    );
  }

  setRolePermissionById(roleId: number, permissionId: number, enabled: boolean): void {
    const transaction = this.database.transaction(() => {
      const role = this.database.prepare("SELECT id, name FROM roles WHERE id = ?").get(roleId) as
        | { id: number; name: string }
        | undefined;
      const permission = this.database
        .prepare("SELECT name FROM permissions WHERE id = ?")
        .get(permissionId) as { name: string } | undefined;
      if (!role || !permission) throw new Error("Role or permission was not found.");
      if (role.name === "super_admin" || role.name === "users") {
        throw new Error(`The ${role.name} role permissions cannot be changed.`);
      }
      if (enabled && permission.name === "roles:manage") {
        throw new Error("Role management is restricted to the configured super administrator.");
      }
      if (!enabled && permission.name === "verification:read") {
        const assignedUsers = this.database
          .prepare(
            `SELECT user_roles.telegram_id FROM user_roles
             JOIN users USING (telegram_id)
             WHERE user_roles.role_id = ? AND users.status = 'verified'`,
          )
          .all(roleId) as { telegram_id: number }[];
        const hasAlternativeAccess = this.database.prepare(
          `SELECT 1 FROM user_roles AS assigned
           JOIN role_permissions USING (role_id)
           JOIN permissions ON permissions.id = role_permissions.permission_id
           WHERE assigned.telegram_id = ? AND permissions.name = 'verification:read'
             AND assigned.role_id <> ? LIMIT 1`,
        );
        if (
          assignedUsers.some(({ telegram_id }) => !hasAlternativeAccess.get(telegram_id, roleId))
        ) {
          throw new Error("Assigned users must retain permission to view Admin Panel.");
        }
      }
      if (enabled) {
        this.database
          .prepare("INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)")
          .run(roleId, permissionId);
      } else {
        this.database
          .prepare("DELETE FROM role_permissions WHERE role_id = ? AND permission_id = ?")
          .run(roleId, permissionId);
      }
    });
    transaction();
  }

  setUserRole(telegramId: number, roleId: number, enabled: boolean): void {
    if (enabled) {
      const role = this.database.prepare("SELECT name FROM roles WHERE id = ?").get(roleId) as
        | { name: string }
        | undefined;
      if (!role) throw new Error("Role not found.");
      if (role.name === "super_admin") {
        throw new Error("The super_admin role is assigned only through configured bootstrap.");
      }
      if (role.name === "users") {
        throw new Error("The default users role is assigned automatically during registration.");
      }
      const user = this.database
        .prepare("SELECT status FROM users WHERE telegram_id = ?")
        .get(telegramId) as { status: UserStatus } | undefined;
      if (user?.status !== "verified") {
        throw new Error("Only verified accounts can receive a role.");
      }
      this.database
        .prepare("INSERT OR IGNORE INTO user_roles (telegram_id, role_id) VALUES (?, ?)")
        .run(telegramId, roleId);
      return;
    }
    const transaction = this.database.transaction(() => {
      const role = this.database.prepare("SELECT name FROM roles WHERE id = ?").get(roleId) as
        | { name: string }
        | undefined;
      if (!role) throw new Error("Role not found.");
      if (role.name === "users")
        throw new Error("The users role cannot be removed from an account.");
      const user = this.database
        .prepare("SELECT status FROM users WHERE telegram_id = ?")
        .get(telegramId) as { status: UserStatus } | undefined;
      const hasAlternativeAccess = this.database
        .prepare(
          `SELECT 1 FROM user_roles AS assigned
         JOIN role_permissions USING (role_id)
         JOIN permissions ON permissions.id = role_permissions.permission_id
         WHERE assigned.telegram_id = ? AND permissions.name = 'verification:read'
           AND assigned.role_id <> ? LIMIT 1`,
        )
        .get(telegramId, roleId);
      const hasPanelAccess = this.database
        .prepare(
          `SELECT 1 FROM role_permissions
         JOIN permissions ON permissions.id = role_permissions.permission_id
         WHERE role_permissions.role_id = ? AND permissions.name = 'verification:read' LIMIT 1`,
        )
        .get(roleId);
      if (user?.status === "verified" && hasPanelAccess && !hasAlternativeAccess) {
        throw new Error("Assign another role with Admin Panel access before revoking this role.");
      }
      this.database
        .prepare("DELETE FROM user_roles WHERE telegram_id = ? AND role_id = ?")
        .run(telegramId, roleId);
    });
    transaction();
  }

  listUserRoles(telegramId: number): number[] {
    return (
      this.database
        .prepare("SELECT role_id FROM user_roles WHERE telegram_id = ?")
        .all(telegramId) as { role_id: number }[]
    ).map(({ role_id }) => role_id);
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
