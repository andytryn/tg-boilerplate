import type Database from "better-sqlite3";
import { readFileSync, readdirSync } from "node:fs";
import { basename, resolve } from "node:path";

interface MigrationSection {
  id: string;
  sql: string;
}

function parseMigrationSections(content: string, fileName: string): MigrationSection[] {
  const headers = [...content.matchAll(/^-- migration: ([a-zA-Z0-9_-]+)\s*$/gm)];
  if (headers.length === 0)
    throw new Error(`Migration file ${fileName} has no migration sections.`);

  const seenIds = new Set<string>();
  return headers.map((header, index) => {
    const id = header[1] ?? "";
    if (seenIds.has(id)) throw new Error(`Duplicate migration ID ${id} in ${fileName}.`);
    seenIds.add(id);

    const start = (header.index ?? 0) + header[0].length;
    const end = headers[index + 1]?.index ?? content.length;
    const sql = content.slice(start, end).trim();
    if (!sql) throw new Error(`Migration ${id} in ${fileName} is empty.`);
    return { id, sql };
  });
}

export function applyMigrationFile(database: Database.Database, filePath: string): void {
  const fileName = basename(filePath);
  const sections = parseMigrationSections(readFileSync(filePath, "utf8"), fileName);
  let hasMigrationTable = Boolean(
    database
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
      .get(),
  );

  for (const section of sections) {
    const version = `${fileName.slice(0, -".sql".length)}:${section.id}`;
    const alreadyApplied = hasMigrationTable
      ? database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(version)
      : false;
    if (alreadyApplied) continue;

    const applyMigration = database.transaction(() => {
      database.exec(section.sql);
      database.prepare("INSERT INTO schema_migrations (version) VALUES (?)").run(version);
    });
    applyMigration();
    hasMigrationTable = true;
  }
}

export function applyMigrations(database: Database.Database, migrationsPath: string): void {
  const migrationFiles = readdirSync(migrationsPath)
    .filter((fileName) => fileName.endsWith(".sql"))
    .sort();

  for (const fileName of migrationFiles) {
    applyMigrationFile(database, resolve(migrationsPath, fileName));
  }
}
