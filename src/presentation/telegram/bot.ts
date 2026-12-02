import { Bot, InlineKeyboard } from "grammy";
import type { UserService } from "../../application/user-service.js";
import type { Language, User } from "../../domain/user.js";
import { t } from "./i18n.js";
import { logger } from "../../infrastructure/logging/logger.js";
import { registerAdminMenu } from "./admin-menu.js";
import { isPrivateChat, notifyVerificationReviewers, statusMessage } from "./shared.js";
import { cancelPendingInput, registerSettingsMenu } from "./settings-menu.js";

export function mainMenuKeyboard(
  language: Language,
  access: { settings: boolean; admin: boolean },
): InlineKeyboard | undefined {
  const keyboard = new InlineKeyboard();
  if (access.settings) keyboard.text(t(language, "settingsButton"), "settings:open");
  if (access.admin) {
    if (access.settings) keyboard.row();
    keyboard.text(t(language, "admin"), "admin:home");
  }
  return access.settings || access.admin ? keyboard : undefined;
}

export function createTelegramBot(
  token: string,
  users: UserService,
  onRestart: () => Promise<void>,
  onShutdown: () => Promise<void>,
): Bot {
  const bot = new Bot(token);

  bot.use(async (context, next) => {
    if (
      context.from &&
      context.chat?.type === "private" &&
      (context.message || context.callbackQuery)
    ) {
      try {
        const existing = users.findByTelegramId(context.from.id);
        if (existing?.status === "verified" && !existing.username && context.from.username) {
          users.register({
            telegramId: context.from.id,
            username: context.from.username,
            firstName: context.from.first_name,
            lastName: context.from.last_name ?? null,
          });
        }
      } catch (error) {
        logger.warn("Could not refresh Telegram profile", {
          telegramId: context.from.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    await next();
  });

  bot.use(async (context, next) => {
    if (context.chat && context.chat.type !== "private") {
      if (context.message?.text?.startsWith("/")) {
        const language =
          context.from && users.findByTelegramId(context.from.id)
            ? users.getLanguage(context.from.id)
            : "id";
        await context.reply(t(language, "onlyPrivate"));
      }
      return;
    }
    await next();
  });

  bot.command("start", async (context) => {
    if (!context.from) return;
    cancelPendingInput(context.from.id);
    const existingUser = users.findByTelegramId(context.from.id);
    const hadPendingVerificationRequest =
      existingUser?.status === "pending" && users.hasPendingVerificationRequest(context.from.id);
    let user: User;
    try {
      user = users.register({
        telegramId: context.from.id,
        username: context.from.username ?? null,
        firstName: context.from.first_name,
        lastName: context.from.last_name ?? null,
      });
    } catch (error) {
      logger.error("Could not register Telegram user", { telegramId: context.from.id, error });
      await context.reply(t("id", "startupError"));
      return;
    }
    logger.info("Telegram user registered or refreshed", {
      telegramId: user.telegramId,
      status: user.status,
    });
    if (
      user.status === "pending" &&
      (existingUser === null ||
        existingUser.status === "rejected" ||
        !hadPendingVerificationRequest)
    ) {
      await notifyVerificationReviewers(context, users, user);
    }
    const language = users.getLanguage(user.telegramId);
    if (user.status === "blocked") {
      await context.reply(statusMessage(user.status, language));
      return;
    }
    if (user.status !== "verified") {
      await context.reply(
        `${t(language, "greeting", { name: user.firstName })}\n\n${statusMessage(user.status, language)}`,
      );
      return;
    }
    const keyboard = mainMenuKeyboard(language, {
      settings: users.canAccessSettingsMenu(user.telegramId),
      admin: users.canAccessAdminPanel(user.telegramId),
    });
    await context.reply(t(language, "hello", { name: user.firstName }), {
      ...(keyboard ? { reply_markup: keyboard } : {}),
    });
  });

  bot.command("cancel", async (context) => {
    if (!context.from || !isPrivateChat(context)) return;
    if (cancelPendingInput(context.from.id)) {
      await context.reply(t(users.getLanguage(context.from.id), "cancelled"));
    } else {
      await context.reply(t(users.getLanguage(context.from.id), "nothingToCancel"));
    }
  });

  registerSettingsMenu(bot, users);
  registerAdminMenu(bot, users, onRestart, onShutdown);

  bot.callbackQuery("menu:home", async (context) => {
    if (!context.from || !isPrivateChat(context)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "homeOnlyPrivate"),
        show_alert: true,
      });
      return;
    }
    const user = users.findByTelegramId(context.from.id);
    if (user?.status !== "verified") {
      await context.editMessageText(
        statusMessage(user?.status ?? null, users.getLanguage(context.from.id)),
      );
      await context.answerCallbackQuery();
      return;
    }
    const language = users.getLanguage(user.telegramId);
    const keyboard = mainMenuKeyboard(language, {
      settings: users.canAccessSettingsMenu(user.telegramId),
      admin: users.canAccessAdminPanel(user.telegramId),
    });
    await context.editMessageText(t(language, "hello", { name: user.firstName }), {
      ...(keyboard ? { reply_markup: keyboard } : {}),
    });
    await context.answerCallbackQuery();
  });

  bot.catch((error) => {
    logger.error("Telegram update failed", error.error);
  });

  return bot;
}
