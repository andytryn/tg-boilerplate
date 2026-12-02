import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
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

const migrationVersion = "20261202000000_initial_schema";
const initialSchemaPath = resolve("db/migrations/20261202000000_initial_schema.sql");
const hasMigrationTable = database
  .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
  .get();

if (!hasMigrationTable) {
  const initialSchema = readFileSync(initialSchemaPath, "utf8")
    .split("-- migrate:down")[0]
    ?.replace(/^-- migrate:up\s*/, "")
    .trim();
  if (!initialSchema) throw new Error("Initial database schema is empty.");

  const applyInitialSchema = database.transaction(() => {
    database.exec(initialSchema);
    database.prepare("INSERT INTO schema_migrations (version) VALUES (?)").run(migrationVersion);
  });
  applyInitialSchema();
} else {
  const hasInitialSchema = database
    .prepare("SELECT 1 FROM schema_migrations WHERE version = ?")
    .get(migrationVersion);
  if (!hasInitialSchema) {
    throw new Error("Database schema is incompatible with this clean boilerplate initial schema.");
  }
  ensureDeleteRequestAuditAction(database);
}

export const userRepository = new SqliteUserRepository(database);
