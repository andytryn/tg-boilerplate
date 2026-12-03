import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Database from "better-sqlite3";
import { SqliteUserSettingsRepository } from "./user-settings-repository.js";

describe("SqliteUserSettingsRepository", () => {
  it("reads defaults and persists language and time-zone preferences independently", () => {
    const database = new Database(":memory:");
    database.exec(`
      CREATE TABLE user_settings (
        telegram_id INTEGER NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (telegram_id, key)
      );
    `);
    const settings = new SqliteUserSettingsRepository(database);

    assert.equal(settings.getLanguage(100), "id");
    assert.equal(settings.getTimeZone(100), "Asia/Jakarta");

    settings.setLanguage(100, "en");
    settings.setTimeZone(100, "Europe/London");
    assert.equal(settings.getLanguage(100), "en");
    assert.equal(settings.getTimeZone(100), "Europe/London");

    settings.setLanguage(100, "id");
    assert.equal(settings.getLanguage(100), "id");
    assert.equal(settings.getTimeZone(100), "Europe/London");
    database.close();
  });

  it("normalizes unsupported stored language values to Indonesian", () => {
    const database = new Database(":memory:");
    database.exec(`
      CREATE TABLE user_settings (
        telegram_id INTEGER NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (telegram_id, key)
      );
      INSERT INTO user_settings (telegram_id, key, value)
      VALUES (100, 'language', 'fr');
    `);
    const settings = new SqliteUserSettingsRepository(database);

    assert.equal(settings.getLanguage(100), "id");
    database.close();
  });
});
