import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { timeZoneKeyboard } from "./keyboards.js";

interface PendingTimeZoneInput {
  chatId: number;
  messageId: number;
}

const pendingTimeZoneInputs = new Map<number, PendingTimeZoneInput>();

export function cancelPendingTimeZoneInput(telegramId: number): boolean {
  return pendingTimeZoneInputs.delete(telegramId);
}

export function registerTimeZoneInputHandlers(bot: Bot, users: UserService): void {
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
}
