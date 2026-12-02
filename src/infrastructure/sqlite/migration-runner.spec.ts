import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { applyMigrationFile, applyMigrations } from "./migration-runner.js";

const temporaryDirectories: string[] = [];

function createMigrationsDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "tg-boilerplate-migrations-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("SQLite migration runner", () => {
  it("applies per-table sections once and safely reruns the migration set", () => {
    const migrationsDirectory = createMigrationsDirectory();
    writeFileSync(
      join(migrationsDirectory, "20261202000000_create_schema_migrations.sql"),
      `-- migration: 001-create-table
CREATE TABLE schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
`,
    );
    writeFileSync(
      join(migrationsDirectory, "20261202000001_create_test_records.sql"),
      `-- migration: 001-create-table
CREATE TABLE test_records (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

-- migration: 002-add-description
ALTER TABLE test_records ADD COLUMN description TEXT NOT NULL DEFAULT '';
`,
    );

    const database = new Database(":memory:");
    try {
      applyMigrations(database, migrationsDirectory);
      database.prepare("INSERT INTO test_records (name) VALUES (?)").run("legacy row");
      applyMigrations(database, migrationsDirectory);

      assert.deepEqual(database.prepare("SELECT name, description FROM test_records").all(), [
        { name: "legacy row", description: "" },
      ]);
      assert.equal(
        (
          database.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get() as {
            count: number;
          }
        ).count,
        3,
      );
    } finally {
      database.close();
    }
  });

  it("applies a new table section to a legacy table while preserving existing rows", () => {
    const migrationsDirectory = createMigrationsDirectory();
    const migrationFile = join(migrationsDirectory, "20261202000001_create_test_records.sql");
    writeFileSync(
      migrationFile,
      `-- migration: 001-create-table
CREATE TABLE test_records (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

-- migration: 002-add-description
ALTER TABLE test_records ADD COLUMN description TEXT NOT NULL DEFAULT '';
`,
    );

    const database = new Database(":memory:");
    database.exec(`
      CREATE TABLE schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE TABLE test_records (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      INSERT INTO schema_migrations (version)
        VALUES ('20261202000001_create_test_records:001-create-table');
      INSERT INTO test_records (name) VALUES ('existing account');
    `);

    try {
      applyMigrationFile(database, migrationFile);
      assert.deepEqual(database.prepare("SELECT name, description FROM test_records").all(), [
        { name: "existing account", description: "" },
      ]);
      assert.equal(
        database
          .prepare("SELECT 1 FROM schema_migrations WHERE version = ?")
          .get("20261202000001_create_test_records:002-add-description") !== undefined,
        true,
      );
    } finally {
      database.close();
    }
  });

  it("does not record a failed section as applied", () => {
    const migrationsDirectory = createMigrationsDirectory();
    const migrationFile = join(migrationsDirectory, "20261202000001_create_test_records.sql");
    writeFileSync(
      migrationFile,
      `-- migration: 001-create-table
CREATE TABLE test_records (id INTEGER PRIMARY KEY);

-- migration: 002-invalid-change
ALTER TABLE table_that_does_not_exist ADD COLUMN value TEXT;
`,
    );

    const database = new Database(":memory:");
    database.exec(`
      CREATE TABLE schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      INSERT INTO schema_migrations (version)
        VALUES ('20261202000001_create_test_records:001-create-table');
    `);

    try {
      assert.throws(() => applyMigrationFile(database, migrationFile));
      assert.equal(
        database
          .prepare("SELECT 1 FROM schema_migrations WHERE version = ?")
          .get("20261202000001_create_test_records:002-invalid-change"),
        undefined,
      );
    } finally {
      database.close();
    }
  });
});
