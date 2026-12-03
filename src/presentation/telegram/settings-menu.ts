import { InlineKeyboard } from "grammy";
import { cancelPendingAdminInput } from "./admin-menu.js";
import type { Context } from "grammy";
import type { UserService } from "../../application/user-service.js";
import type { Language } from "../../domain/user.js";
import { t } from "./i18n.js";
import { isPrivateChat } from "./shared.js";

const pendingTimeZoneInputs = new Map<number, { chatId: number; messageId: number }>();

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

export function cancelPendingInput(telegramId: number): boolean {
  return pendingTimeZoneInputs.delete(telegramId) || cancelPendingAdminInput(telegramId);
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

export function registerSettingsMenu(bot: import("grammy").Bot, users: UserService): void {
  bot.callbackQuery("settings:open", async (context) => {
    if (!context.from || !isPrivateChat(context) || !users.canAccessSettingsMenu(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "accessDenied"),
        show_alert: true,
      });
      return;
    }
    await showSettingsMenu(context, users);
  });
  bot.callbackQuery("settings:admin", async (context) => {
    if (!context.from || !isPrivateChat(context) || !users.canAccessAdminPanel(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "accessDenied"),
        show_alert: true,
      });
      return;
    }
    const language = users.getLanguage(context.from.id);
    const keyboard = adminSettingsKeyboard(language, {
      users: users.canAccessUserMenu(context.from.id),
      roles: users.canAccessRoleMenu(context.from.id),
      permissions: users.canAccessPermissionMenu(context.from.id),
      bot: users.canAccessBotMenu(context.from.id),
    });
    await context.editMessageText(t(language, "adminHome"), { reply_markup: keyboard });
    await context.answerCallbackQuery();
  });
  bot.callbackQuery("settings:timezone", (context) => showTimeZoneMenu(context, users));
  bot.callbackQuery("settings:timezone:custom", async (context) => {
    if (
      !context.from ||
      !isPrivateChat(context) ||
      !users.canAccessSettingsMenu(context.from.id) ||
      !users.canAccessTimeZoneMenu(context.from.id)
    ) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "accessDenied"),
        show_alert: true,
      });
      return;
    }
    const message = context.callbackQuery.message;
    if (!message) {
      await context.answerCallbackQuery({ show_alert: true });
      return;
    }
    pendingTimeZoneInputs.set(context.from.id, {
      chatId: message.chat.id,
      messageId: message.message_id,
    });
    const language = users.getLanguage(context.from.id);
    await context.reply(t(language, "timeZoneInputPrompt"), {
      reply_markup: { force_reply: true, selective: true },
    });
    await context.answerCallbackQuery();
  });
  bot.on("message:text", async (context, next) => {
    const telegramId = context.from?.id;
    if (!telegramId || !isPrivateChat(context)) return next();
    const pending = pendingTimeZoneInputs.get(telegramId);
    if (!pending) return next();

    if (context.message.text.startsWith("/")) return next();

    const language = users.getLanguage(telegramId);
    if (!users.canAccessSettingsMenu(telegramId) || !users.canAccessTimeZoneMenu(telegramId)) {
      pendingTimeZoneInputs.delete(telegramId);
      await context.reply(t(language, "accessDenied"));
      return;
    }
    try {
      users.setTimeZone(telegramId, context.message.text.trim());
    } catch {
      await context.reply(t(language, "timeZoneInputInvalid"));
      return;
    }
    pendingTimeZoneInputs.delete(telegramId);
    const zone = users.getTimeZone(telegramId);
    await context.api.editMessageText(
      pending.chatId,
      pending.messageId,
      t(language, "timeZoneText", { zone }),
      { reply_markup: timeZoneKeyboard(zone, language) },
    );
    await context.reply(t(language, "timezoneSaved", { zone }));
  });
  bot.callbackQuery("settings:language", async (context) => {
    if (!context.from || !isPrivateChat(context)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "settingsPrivate"),
        show_alert: true,
      });
      return;
    }
    if (
      !users.canAccessSettingsMenu(context.from.id) ||
      !users.canAccessLanguageMenu(context.from.id)
    ) {
      await context.answerCallbackQuery({
        text: t(users.getLanguage(context.from.id), "accessDenied"),
        show_alert: true,
      });
      return;
    }
    const language = users.getLanguage(context.from.id);
    const keyboard = languageKeyboard(language);
    const prompt = t(language, "languagePrompt");
    await context.editMessageText(prompt, { reply_markup: keyboard });
    await context.answerCallbackQuery();
  });
  bot.callbackQuery(/^language:set:(id|en)$/, async (context) => {
    if (
      !context.from ||
      !isPrivateChat(context) ||
      !users.canAccessSettingsMenu(context.from.id) ||
      !users.canAccessLanguageMenu(context.from.id)
    ) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "accessDenied"),
        show_alert: true,
      });
      return;
    }
    const language = String(context.match[1]) as Language;
    users.setLanguage(context.from.id, language);
    await showSettingsMenu(context, users, false);
    await context.answerCallbackQuery({ text: t(language, "languageChanged") });
  });
  bot.callbackQuery(/^timezone:set:(.+)$/, async (context) => {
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
    try {
      const zone = String(context.match[1]);
      users.setTimeZone(context.from.id, zone);
      await showTimeZoneMenu(context, users, false);
      const language = users.getLanguage(context.from.id);
      await context.answerCallbackQuery({ text: t(language, "timezoneSaved", { zone }) });
    } catch {
      await context.answerCallbackQuery({
        text: t(users.getLanguage(context.from.id), "timezoneInvalid"),
        show_alert: true,
      });
    }
  });
}
