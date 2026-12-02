import type Database from "better-sqlite3";

export function ensureDeleteRequestAuditAction(database: Database.Database): void {
  const auditSchema = database
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'audit_logs'")
    .get() as { sql: string } | undefined;
  if (!auditSchema) throw new Error("The audit_logs table is missing from the database.");
  if (auditSchema.sql.includes("'delete_request'")) return;

  const upgrade = database.transaction(() => {
    database.exec("ALTER TABLE audit_logs RENAME TO audit_logs_before_delete_request");
    database.exec("DROP INDEX IF EXISTS audit_logs_target_created_at_idx");
    database.exec(`
      CREATE TABLE audit_logs (
        id INTEGER PRIMARY KEY,
        actor_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
        target_telegram_id INTEGER NOT NULL REFERENCES users (telegram_id),
        action TEXT NOT NULL CHECK (
          action IN (
            'verify', 'reject', 'unverify', 'block', 'unblock', 'delete_request',
            'role_grant', 'role_revoke'
          )
        ),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `);
    database.exec(`
      INSERT INTO audit_logs (id, actor_telegram_id, target_telegram_id, action, created_at)
      SELECT id, actor_telegram_id, target_telegram_id, action, created_at
      FROM audit_logs_before_delete_request
    `);
    database.exec("DROP TABLE audit_logs_before_delete_request");
    database.exec(
      "CREATE INDEX audit_logs_target_created_at_idx ON audit_logs (target_telegram_id, created_at)",
    );
  });
  upgrade();
}
