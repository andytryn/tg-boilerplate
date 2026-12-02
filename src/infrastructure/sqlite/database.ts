import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { env } from "../../config/env.js";
import { SqliteUserRepository } from "./user-repository.js";

const databasePath = resolve(env.databasePath);
mkdirSync(dirname(databasePath), { recursive: true });

export const database = new Database(databasePath);
database.pragma("foreign_keys = ON");
database.pragma("journal_mode = WAL");
const initialMigration = readFileSync(
  resolve("db/migrations/20261202000000_initial_schema.sql"),
  "utf8",
).split("-- migrate:down")[0];
if (!initialMigration) throw new Error("Initial database schema is empty.");
const migrationVersion = "20261202000000_initial_schema";
const migration = initialMigration.replace(/^-- migrate:up\s*/, "").trim();
const hasMigrationTable = database
  .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
  .get();
if (!hasMigrationTable) {
  const applyMigration = database.transaction(() => {
    database.exec(migration);
    database.prepare("INSERT INTO schema_migrations (version) VALUES (?)").run(migrationVersion);
  });
  applyMigration();
} else {
  const hasMigration = database
    .prepare("SELECT 1 FROM schema_migrations WHERE version = ?")
    .get(migrationVersion);
  if (!hasMigration) {
    throw new Error(
      "Database schema is incompatible with this clean boilerplate initial migration.",
    );
  }
}

export const userRepository = new SqliteUserRepository(database);
