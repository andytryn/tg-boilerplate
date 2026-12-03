import type Database from "better-sqlite3";
import type { PermissionDefinition, RoleDefinition, UserStatus } from "../../domain/user.js";

export class SqliteRoleRepository {
  constructor(private readonly database: Database.Database) {}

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
        const assignedVerifiedUser = this.database
          .prepare(
            `SELECT 1 FROM user_roles
             JOIN users USING (telegram_id)
             WHERE user_roles.role_id = ? AND users.status = 'verified' LIMIT 1`,
          )
          .get(roleId);
        if (assignedVerifiedUser) {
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
      const transaction = this.database.transaction(() => {
        const user = this.database
          .prepare(
            `SELECT users.status,
                    EXISTS (
                      SELECT 1 FROM user_roles
                      JOIN roles ON roles.id = user_roles.role_id
                      WHERE user_roles.telegram_id = users.telegram_id
                        AND roles.name = 'super_admin'
                    ) AS is_super_admin
             FROM users WHERE users.telegram_id = ?`,
          )
          .get(telegramId) as { status: UserStatus; is_super_admin: number } | undefined;
        if (user?.status !== "verified") {
          throw new Error("Only verified accounts can receive a role.");
        }
        if (user.is_super_admin) {
          throw new Error("The configured super administrator role cannot be changed.");
        }
        this.database.prepare("DELETE FROM user_roles WHERE telegram_id = ?").run(telegramId);
        this.database
          .prepare("INSERT INTO user_roles (telegram_id, role_id) VALUES (?, ?)")
          .run(telegramId, roleId);
      });
      transaction();
      return;
    }
    const transaction = this.database.transaction(() => {
      const role = this.database.prepare("SELECT name FROM roles WHERE id = ?").get(roleId) as
        | { name: string }
        | undefined;
      if (!role) throw new Error("Role not found.");
      if (role.name === "users")
        throw new Error("The users role cannot be removed from an account.");
      if (role.name === "super_admin") {
        throw new Error("The super_admin role can only be removed through configured bootstrap.");
      }
      const user = this.database
        .prepare(
          `SELECT EXISTS (
             SELECT 1 FROM user_roles
             JOIN roles ON roles.id = user_roles.role_id
             WHERE user_roles.telegram_id = users.telegram_id
               AND roles.name = 'super_admin'
           ) AS is_super_admin
           FROM users WHERE users.telegram_id = ?`,
        )
        .get(telegramId) as { is_super_admin: number } | undefined;
      if (!user) throw new Error("User not found.");
      if (user.is_super_admin) {
        throw new Error("The configured super administrator role cannot be changed.");
      }
      this.database
        .prepare("DELETE FROM user_roles WHERE telegram_id = ? AND role_id = ?")
        .run(telegramId, roleId);
      const remainingRoles = this.database
        .prepare("SELECT 1 FROM user_roles WHERE telegram_id = ? LIMIT 1")
        .get(telegramId);
      if (!remainingRoles) {
        const defaultRole = this.database
          .prepare("SELECT id FROM roles WHERE name = 'users'")
          .get() as { id: number } | undefined;
        if (!defaultRole) {
          throw new Error("The default users role is missing from the initial schema.");
        }
        this.database
          .prepare("INSERT INTO user_roles (telegram_id, role_id) VALUES (?, ?)")
          .run(telegramId, defaultRole.id);
      }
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
}
