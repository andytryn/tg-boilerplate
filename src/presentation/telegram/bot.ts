import { Bot, InlineKeyboard } from "grammy";
import type { UserService } from "../../application/user-service.js";
import type { ModerationAction, User } from "../../domain/user.js";
import { PERMISSIONS } from "../../domain/user.js";
import { t } from "./i18n.js";
import { logger } from "../../infrastructure/logging/logger.js";
import { registerAdminMenu } from "./admin-menu.js";
import { isPrivateChat, notifyUser, statusMessage } from "./shared.js";
import { registerSettingsMenu } from "./settings-menu.js";

async function moderateAndNotify(
  context: import("grammy").Context,
  users: UserService,
  actorTelegramId: number,
  targetTelegramId: number,
  action: ModerationAction,
): Promise<User | null> {
  const user = users.moderate(actorTelegramId, targetTelegramId, action);
  if (user)
    await notifyUser(context, targetTelegramId, action, users.getLanguage(targetTelegramId));
  return user;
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
    const language = users.getLanguage(user.telegramId);
    if (user.status === "blocked") {
      await context.reply(statusMessage(user.status, language));
      return;
    }
    if (user.status !== "verified") {
      await context.reply(
        `${t(language, "greeting")(user.firstName)}\n━━━━━━━━━━━━━━━━━━━━\n${statusMessage(user.status, language)}`,
      );
      return;
    }
    const keyboard = new InlineKeyboard().text(t(language, "settings"), "settings:open");
    await context.reply(t(language, "hello")(user.firstName), { reply_markup: keyboard });
  });

  bot.command("help", async (context) => {
    const user = context.from ? users.findByTelegramId(context.from.id) : null;
    const language = user ? users.getLanguage(user.telegramId) : "id";
    await context.reply(t(language, "help"));
  });

  bot.command("settings", async (context) => {
    if (!context.from || !isPrivateChat(context)) return;
    const user = users.findByTelegramId(context.from.id);
    if (user?.status !== "verified") {
      await context.reply(statusMessage(user?.status ?? null, users.getLanguage(context.from.id)));
      return;
    }
    const language = users.getLanguage(context.from.id);
    const keyboard = new InlineKeyboard().text(t(language, "settings"), "settings:open");
    await context.reply(t(language, "settings"), { reply_markup: keyboard });
  });

  bot.command("admin", async (context) => {
    if (!context.from || !isPrivateChat(context)) return;
    if (!users.isTrustedAdmin(context.from.id)) {
      await context.reply(t(users.getLanguage(context.from.id), "onlyAdmin"));
      return;
    }
    const language = users.getLanguage(context.from.id);
    await context.reply(t(language, "adminHome"), {
      reply_markup: new InlineKeyboard().text(t(language, "admin"), "admin:home"),
    });
  });

  bot.command("grantmod", async (context) => {
    if (!context.from) return;
    const telegramId = Number(context.match.trim());
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
      await context.reply(t(users.getLanguage(context.from.id), "usageGrantMod"));
      return;
    }
    try {
      users.setModerator(context.from.id, telegramId, true);
      await notifyUser(context, telegramId, "role_grant", users.getLanguage(telegramId));
      const language = users.getLanguage(context.from.id);
      await context.reply(t(language, "moderatorGranted")(telegramId));
    } catch {
      await context.reply(t(users.getLanguage(context.from.id), "onlySuperRoles"));
    }
  });

  bot.command("revokemod", async (context) => {
    if (!context.from) return;
    const telegramId = Number(context.match.trim());
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
      await context.reply(t(users.getLanguage(context.from.id), "usageRevokeMod"));
      return;
    }
    try {
      users.setModerator(context.from.id, telegramId, false);
      await notifyUser(context, telegramId, "role_revoke", users.getLanguage(telegramId));
      const language = users.getLanguage(context.from.id);
      await context.reply(t(language, "moderatorRevoked")(telegramId));
    } catch {
      await context.reply(t(users.getLanguage(context.from.id), "onlySuperRoles"));
    }
  });

  bot.command("pending", async (context) => {
    if (!context.from || !users.hasPermission(context.from.id, PERMISSIONS.VERIFICATION_READ)) {
      await context.reply(t(context.from ? users.getLanguage(context.from.id) : "id", "denied"));
      return;
    }
    const pending = users.listPendingRequests(context.from.id, 0, 20);
    if (pending.length === 0) {
      await context.reply(t(users.getLanguage(context.from.id), "noPendingUsers"));
      return;
    }
    const text = pending
      .map(
        (user) =>
          `• ${user.telegramId} — ${user.firstName}${user.username ? ` (@${user.username})` : ""}`,
      )
      .join("\n");
    await context.reply(
      t(users.getLanguage(context.from.id), "pendingTitleCommand")(
        users.countPendingRequests(context.from.id),
        text,
      ),
    );
  });

  bot.command("reject", async (context) => {
    if (!context.from) return;
    const telegramId = Number(context.match.trim());
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
      await context.reply(t(users.getLanguage(context.from.id), "commandRejectUsage"));
      return;
    }
    try {
      const user = await moderateAndNotify(context, users, context.from.id, telegramId, "reject");
      const language = users.getLanguage(context.from.id);
      await context.reply(
        user
          ? t(language, "commandRejectDone")(telegramId)
          : t(language, "accountMissing")(telegramId),
      );
    } catch {
      await context.reply(t(users.getLanguage(context.from.id), "deniedAction"));
    }
  });

  bot.command("unverify", async (context) => {
    if (!context.from) return;
    const telegramId = Number(context.match.trim());
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
      await context.reply(t(users.getLanguage(context.from.id), "commandUnverifyUsage"));
      return;
    }
    try {
      const user = await moderateAndNotify(context, users, context.from.id, telegramId, "unverify");
      const language = users.getLanguage(context.from.id);
      await context.reply(
        user
          ? t(language, "commandActionUnverifyDone")(telegramId)
          : t(language, "accountMissing")(telegramId),
      );
    } catch {
      await context.reply(t(users.getLanguage(context.from.id), "deniedAction"));
    }
  });

  bot.command("block", async (context) => {
    if (!context.from) return;
    const telegramId = Number(context.match.trim());
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
      await context.reply(t(users.getLanguage(context.from.id), "commandBlockUsage"));
      return;
    }
    try {
      const user = await moderateAndNotify(context, users, context.from.id, telegramId, "block");
      const language = users.getLanguage(context.from.id);
      await context.reply(
        user
          ? t(language, "commandActionBlockDone")(telegramId)
          : t(language, "accountMissing")(telegramId),
      );
    } catch {
      await context.reply(t(users.getLanguage(context.from.id), "deniedAction"));
    }
  });

  bot.command("unblock", async (context) => {
    if (!context.from) return;
    const telegramId = Number(context.match.trim());
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
      await context.reply(t(users.getLanguage(context.from.id), "commandUnblockUsage"));
      return;
    }
    try {
      const user = await moderateAndNotify(context, users, context.from.id, telegramId, "unblock");
      const language = users.getLanguage(context.from.id);
      await context.reply(
        user
          ? t(language, "commandActionUnblockDone")(telegramId)
          : t(language, "accountMissing")(telegramId),
      );
    } catch {
      await context.reply(t(users.getLanguage(context.from.id), "deniedAction"));
    }
  });

  bot.command("verify", async (context) => {
    if (!context.from) return;
    const telegramId = Number(context.match.trim());
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
      await context.reply(t(users.getLanguage(context.from.id), "commandVerifyUsage"));
      return;
    }
    try {
      const user = await moderateAndNotify(context, users, context.from.id, telegramId, "verify");
      const language = users.getLanguage(context.from.id);
      await context.reply(
        user
          ? t(language, "commandVerifyDone")(telegramId)
          : t(language, "accountMissing")(telegramId),
      );
    } catch {
      await context.reply(t(users.getLanguage(context.from.id), "deniedAction"));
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
    const keyboard = new InlineKeyboard().text(t(language, "settings"), "settings:open");
    await context.editMessageText(t(language, "hello")(user.firstName), { reply_markup: keyboard });
    await context.answerCallbackQuery();
  });

  bot.catch((error) => {
    logger.error("Telegram update failed", error.error);
  });

  return bot;
}
