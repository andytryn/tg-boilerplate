import type { Context } from "grammy";
import { type Bot, InlineKeyboard } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { addMainMenuButton } from "./shared.js";

export async function showBotSettings(context: Context, users: UserService): Promise<void> {
  if (!context.from || !isPrivateChat(context) || !users.canAccessBotMenu(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(context.from ? users.getLanguage(context.from.id) : "id", "onlySuperAdmin"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const keyboard = new InlineKeyboard();
  if (users.hasPermission(context.from.id, "bot:restart")) {
    keyboard.text(t(language, "restart"), "admin:restart");
  }
  if (users.hasPermission(context.from.id, "bot:shutdown")) {
    keyboard.text(t(language, "shutdown"), "admin:shutdown");
  }
  keyboard.row().text(t(language, "back"), "admin:home");
  addMainMenuButton(keyboard, language);
  await context.editMessageText(t(language, "botSettingsTitle"), { reply_markup: keyboard });
  await context.answerCallbackQuery();
}

export function registerConfirmAction(
  bot: Bot,
  users: UserService,
  action: "restart" | "shutdown",
  callback: () => Promise<void>,
): void {
  const canPerformAction = (telegramId: number): boolean => {
    try {
      users.requireBotAction(telegramId, action);
      return true;
    } catch {
      return false;
    }
  };
  bot.callbackQuery(`admin:${action}`, async (context) => {
    if (!context.from || !isPrivateChat(context) || !canPerformAction(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "onlySuperAdmin"),
        show_alert: true,
      });
      return;
    }
    const language = users.getLanguage(context.from.id);
    const isRestart = action === "restart";
    const keyboard = new InlineKeyboard()
      .text(
        isRestart ? t(language, "confirmRestart") : t(language, "confirmShutdown"),
        `admin:${action}:confirm`,
      )
      .row()
      .text(t(language, "back"), "admin:bot");
    addMainMenuButton(keyboard, language);
    await context.editMessageText(isRestart ? t(language, "confirm") : t(language, "confirmStop"), {
      reply_markup: keyboard,
    });
    await context.answerCallbackQuery();
  });
  bot.callbackQuery(`admin:${action}:confirm`, async (context) => {
    if (!context.from || !isPrivateChat(context) || !canPerformAction(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "onlySuperAdmin"),
        show_alert: true,
      });
      return;
    }
    const language = users.getLanguage(context.from.id);
    await context.editMessageText(
      action === "restart" ? t(language, "restarting") : t(language, "shuttingDown"),
    );
    await context.answerCallbackQuery();
    setTimeout(() => {
      void callback();
    }, 100);
  });
}
