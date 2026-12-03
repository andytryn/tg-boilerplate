import type { Context } from "grammy";
import { InlineKeyboard } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { settingsMenuCallbacks, timeZoneKeyboard } from "./keyboards.js";

export async function showSettingsMenu(
  context: Context,
  users: UserService,
  answerCallback = true,
): Promise<void> {
  if (!context.from || !isPrivateChat(context)) {
    await context.answerCallbackQuery({
      text: t(context.from ? users.getLanguage(context.from.id) : "id", "settingsPrivate"),
      show_alert: true,
    });
    return;
  }
  if (!users.canAccessSettingsMenu(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(users.getLanguage(context.from.id), "accessDenied"),
      show_alert: true,
    });
    return;
  }

  const language = users.getLanguage(context.from.id);
  const keyboard = new InlineKeyboard();
  const menuCallbacks = settingsMenuCallbacks({
    settings: users.canAccessSettingsMenu(context.from.id),
    timezone: users.canAccessTimeZoneMenu(context.from.id),
    language: users.canAccessLanguageMenu(context.from.id),
    admin: users.canAccessAdminPanel(context.from.id),
  });
  if (menuCallbacks.includes("settings:timezone")) {
    keyboard.text(t(language, "timezone"), "settings:timezone");
  }
  if (menuCallbacks.includes("settings:language")) {
    keyboard.text(t(language, "language"), "settings:language");
  }
  if (menuCallbacks.includes("settings:admin")) {
    keyboard.row().text(t(language, "admin"), "settings:admin");
  }
  keyboard.row().text(t(language, "home"), "menu:home");

  await context.editMessageText(t(language, "settings"), { reply_markup: keyboard });
  if (answerCallback) await context.answerCallbackQuery();
}

export async function showTimeZoneMenu(
  context: Context,
  users: UserService,
  answerCallback = true,
): Promise<void> {
  if (!context.from || !isPrivateChat(context)) {
    await context.answerCallbackQuery({
      text: t(context.from ? users.getLanguage(context.from.id) : "id", "settingsPrivate"),
      show_alert: true,
    });
    return;
  }
  if (
    !users.canAccessSettingsMenu(context.from.id) ||
    !users.canAccessTimeZoneMenu(context.from.id)
  ) {
    await context.answerCallbackQuery({
      text: t(users.getLanguage(context.from.id), "accessDenied"),
      show_alert: true,
    });
    return;
  }
  const current = users.getTimeZone(context.from.id);
  const language = users.getLanguage(context.from.id);
  await context.editMessageText(t(language, "timeZoneText", { zone: current }), {
    reply_markup: timeZoneKeyboard(current, language),
  });
  if (answerCallback) await context.answerCallbackQuery();
}
