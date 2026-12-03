import { InlineKeyboard } from "grammy";
import type { Language } from "../../../domain/user.js";
import { t } from "../i18n.js";

export function settingsMenuCallbacks(access: {
  settings: boolean;
  timezone: boolean;
  language: boolean;
  admin: boolean;
}): string[] {
  const callbacks: string[] = [];
  if (access.settings && access.timezone) callbacks.push("settings:timezone");
  if (access.settings && access.language) callbacks.push("settings:language");
  if (access.settings && access.admin) callbacks.push("settings:admin");
  if (access.settings) callbacks.push("menu:home");
  return callbacks;
}

export function adminSettingsKeyboard(
  language: Language,
  access: { users: boolean; roles: boolean; permissions: boolean; bot: boolean },
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  if (access.users) keyboard.text(t(language, "adminUsers"), "admin:users");
  if (access.roles) keyboard.row().text(t(language, "roleMenu"), "admin:roles");
  if (access.permissions) keyboard.text(t(language, "permissionMenu"), "admin:permissions");
  if (access.bot) keyboard.row().text(t(language, "botSettings"), "admin:bot");
  return keyboard
    .row()
    .text(t(language, "back"), "settings:open")
    .row()
    .text(t(language, "home"), "menu:home");
}

export function languageKeyboard(language: Language): InlineKeyboard {
  return new InlineKeyboard()
    .text("🇮🇩 Bahasa Indonesia", "language:set:id")
    .row()
    .text("🇬🇧 English", "language:set:en")
    .row()
    .text(t(language, "backSettings"), "settings:open")
    .row()
    .text(t(language, "home"), "menu:home");
}

export function timeZoneKeyboard(current: string, language: Language): InlineKeyboard {
  return new InlineKeyboard()
    .text(
      current === "Asia/Jakarta" ? "✅ Asia/Jakarta" : "Asia/Jakarta",
      "timezone:set:Asia/Jakarta",
    )
    .text(current === "UTC" ? "✅ UTC" : "UTC", "timezone:set:UTC")
    .row()
    .text(
      current === "Asia/Singapore" ? "✅ Asia/Singapore" : "Asia/Singapore",
      "timezone:set:Asia/Singapore",
    )
    .text(current === "Asia/Tokyo" ? "✅ Asia/Tokyo" : "Asia/Tokyo", "timezone:set:Asia/Tokyo")
    .row()
    .text(t(language, "customTimeZone"), "settings:timezone:custom")
    .row()
    .text(t(language, "backSettings"), "settings:open")
    .row()
    .text(t(language, "home"), "menu:home");
}
