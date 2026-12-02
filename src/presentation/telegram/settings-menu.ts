import { InlineKeyboard } from "grammy";
import type { Context } from "grammy";
import type { UserService } from "../../application/user-service.js";
import type { Language } from "../../domain/user.js";
import { t } from "./i18n.js";
import { isPrivateChat } from "./shared.js";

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
  if (users.findByTelegramId(context.from.id)?.status !== "verified") {
    await context.answerCallbackQuery({
      text: t(users.getLanguage(context.from.id), "notVerified"),
      show_alert: true,
    });
    return;
  }

  const language = users.getLanguage(context.from.id);
  const keyboard = new InlineKeyboard()
    .text(t(language, "timezone"), "settings:timezone")
    .row()
    .text(t(language, "language"), "settings:language");
  if (users.isTrustedAdmin(context.from.id)) {
    keyboard.row().text(t(language, "admin"), "admin:home");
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
  if (users.findByTelegramId(context.from.id)?.status !== "verified") {
    await context.answerCallbackQuery({
      text: t(users.getLanguage(context.from.id), "notVerified"),
      show_alert: true,
    });
    return;
  }
  const current = users.getTimeZone(context.from.id);
  const language = users.getLanguage(context.from.id);
  const keyboard = new InlineKeyboard()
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
    .text(t(language, "backSettings"), "settings:open");
  await context.editMessageText(t(language, "timeZoneText")(current), { reply_markup: keyboard });
  if (answerCallback) await context.answerCallbackQuery();
}

export function registerSettingsMenu(bot: import("grammy").Bot, users: UserService): void {
  bot.callbackQuery("settings:open", (context) => showSettingsMenu(context, users));
  bot.callbackQuery("settings:timezone", (context) => showTimeZoneMenu(context, users));
  bot.callbackQuery("settings:language", async (context) => {
    if (!context.from || !isPrivateChat(context)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "settingsPrivate"),
        show_alert: true,
      });
      return;
    }
    const language = users.getLanguage(context.from.id);
    const keyboard = new InlineKeyboard()
      .text(`${language === "id" ? "✅ " : ""}🇮🇩 Bahasa Indonesia`, "language:set:id")
      .row()
      .text(`${language === "en" ? "✅ " : ""}🇬🇧 English`, "language:set:en")
      .row()
      .text(t(language, "backSettings"), "settings:open");
    const prompt = t(language, "languagePrompt");
    await context.editMessageText(prompt, { reply_markup: keyboard });
    await context.answerCallbackQuery();
  });
  bot.callbackQuery(/^language:set:(id|en)$/, async (context) => {
    if (
      !context.from ||
      !isPrivateChat(context) ||
      users.findByTelegramId(context.from.id)?.status !== "verified"
    ) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "notVerified"),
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
    if (users.findByTelegramId(context.from.id)?.status !== "verified") {
      await context.answerCallbackQuery({
        text: t(users.getLanguage(context.from.id), "notVerified"),
        show_alert: true,
      });
      return;
    }
    try {
      const zone = String(context.match[1]);
      users.setTimeZone(context.from.id, zone);
      await showTimeZoneMenu(context, users, false);
      const language = users.getLanguage(context.from.id);
      await context.answerCallbackQuery({ text: t(language, "timezoneSaved")(zone) });
    } catch {
      await context.answerCallbackQuery({
        text: t(users.getLanguage(context.from.id), "timezoneInvalid"),
        show_alert: true,
      });
    }
  });
}
