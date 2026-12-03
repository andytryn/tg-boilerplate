import assert from "node:assert/strict";
import test from "node:test";
import {
  adminSettingsKeyboard,
  languageKeyboard,
  settingsMenuCallbacks,
  timeZoneKeyboard,
} from "./settings-menu.js";

test("adds Main Menu after Back on the Admin Panel menu", () => {
  const keyboard = adminSettingsKeyboard("id", {
    users: true,
    roles: true,
    permissions: true,
    bot: true,
  });
  assert.deepEqual(
    keyboard.inline_keyboard
      .flat()
      .map((button) => ("callback_data" in button ? button.callback_data : undefined)),
    ["admin:users", "admin:roles", "admin:permissions", "admin:bot", "settings:open", "menu:home"],
  );
});

test("orders language choices before Settings and Main Menu navigation", () => {
  const keyboard = languageKeyboard("id");
  assert.deepEqual(
    keyboard.inline_keyboard.map((row: { text: string; callback_data?: string }[]) =>
      row.map((button) => ({ text: button.text, callback_data: button.callback_data })),
    ),
    [
      [{ text: "🇮🇩 Bahasa Indonesia", callback_data: "language:set:id" }],
      [{ text: "🇬🇧 English", callback_data: "language:set:en" }],
      [{ text: "⬅️ Kembali ke Pengaturan", callback_data: "settings:open" }],
      [{ text: "🏠 Menu Utama", callback_data: "menu:home" }],
    ],
  );
});

test("orders time-zone navigation after the custom-zone option", () => {
  assert.deepEqual(
    timeZoneKeyboard("Asia/Jakarta", "id").inline_keyboard.map((row) =>
      row.map((button) => ({
        text: button.text,
        callback_data: "callback_data" in button ? button.callback_data : undefined,
      })),
    ),
    [
      [
        { text: "✅ Asia/Jakarta", callback_data: "timezone:set:Asia/Jakarta" },
        { text: "UTC", callback_data: "timezone:set:UTC" },
      ],
      [
        { text: "Asia/Singapore", callback_data: "timezone:set:Asia/Singapore" },
        { text: "Asia/Tokyo", callback_data: "timezone:set:Asia/Tokyo" },
      ],
      [{ text: "✍️ Masukkan zona waktu lain", callback_data: "settings:timezone:custom" }],
      [{ text: "⬅️ Kembali ke Pengaturan", callback_data: "settings:open" }],
      [{ text: "🏠 Menu Utama", callback_data: "menu:home" }],
    ],
  );
});

test("shows only independently authorized Settings menu entries", () => {
  assert.deepEqual(
    settingsMenuCallbacks({ settings: true, timezone: false, language: true, admin: false }),
    ["settings:language", "menu:home"],
  );
  assert.deepEqual(
    settingsMenuCallbacks({ settings: false, timezone: true, language: true, admin: true }),
    [],
  );
  assert.deepEqual(
    settingsMenuCallbacks({ settings: true, timezone: true, language: true, admin: true }),
    ["settings:timezone", "settings:language", "settings:admin", "menu:home"],
  );
});
