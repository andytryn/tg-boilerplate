import Database from "better-sqlite3";
import { readFileSync, readdirSync } from "node:fs";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { env } from "../../config/env.js";
import { ensureDeleteRequestAuditAction } from "./schema-compatibility.js";
import { SqliteUserRepository } from "./user-repository.js";

const databasePath = resolve(env.databasePath);
mkdirSync(dirname(databasePath), { recursive: true });

export const database = new Database(databasePath);
database.pragma("foreign_keys = ON");
database.pragma("journal_mode = WAL");
const migrationsPath = resolve("db/migrations");
const migrations = readdirSync(migrationsPath)
  .filter((fileName) => fileName.endsWith(".sql"))
  .sort();
const initialMigrationVersion = "20261202000000_initial_schema";
const hasMigrationTable = database
  .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
  .get();
if (
  hasMigrationTable &&
  !database
    .prepare("SELECT 1 FROM schema_migrations WHERE version = ?")
    .get(initialMigrationVersion)
) {
  throw new Error("Database schema is incompatible with this clean boilerplate initial migration.");
}
for (const fileName of migrations) {
  const version = fileName.slice(0, -".sql".length);
  const alreadyApplied = hasMigrationTable
    ? database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(version)
    : false;
  if (alreadyApplied) {
    if (version === initialMigrationVersion) ensureDeleteRequestAuditAction(database);
    continue;
  }

  const migrationFile = readFileSync(resolve(migrationsPath, fileName), "utf8");
  const migration = migrationFile
    .split("-- migrate:down")[0]
    ?.replace(/^-- migrate:up\s*/, "")
    .trim();
  if (!migration) throw new Error(`Migration ${version} has no up migration.`);

  const applyMigration = database.transaction(() => {
    database.exec(migration);
    database.prepare("INSERT INTO schema_migrations (version) VALUES (?)").run(version);
  });
  applyMigration();
}

export const userRepository = new SqliteUserRepository(database);
