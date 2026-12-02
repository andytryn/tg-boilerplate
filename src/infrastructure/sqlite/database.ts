import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { env } from "../../config/env.js";
import { applyMigrations } from "./migration-runner.js";
import { SqliteUserRepository } from "./user-repository.js";

const databasePath = resolve(env.databasePath);
mkdirSync(dirname(databasePath), { recursive: true });

export const database = new Database(databasePath);
database.pragma("foreign_keys = ON");
database.pragma("journal_mode = WAL");

applyMigrations(database, resolve("db/migrations"));

export const userRepository = new SqliteUserRepository(database);
