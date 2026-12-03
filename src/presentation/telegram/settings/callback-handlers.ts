import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import type { Language } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { languageKeyboard } from "./keyboards.js";
import { showSettingsMenu, showTimeZoneMenu } from "./screens.js";

export function registerSettingsCallbackHandlers(bot: Bot, users: UserService): void {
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

  bot.callbackQuery("settings:timezone", (context) => showTimeZoneMenu(context, users));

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
    await context.editMessageText(t(language, "languagePrompt"), {
      reply_markup: languageKeyboard(language),
    });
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
