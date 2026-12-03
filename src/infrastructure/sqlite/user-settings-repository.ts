import type Database from "better-sqlite3";
import type { Language } from "../../domain/user.js";

export class SqliteUserSettingsRepository {
  constructor(private readonly database: Database.Database) {}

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
}
