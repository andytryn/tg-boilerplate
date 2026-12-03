import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { registerConfirmAction, showBotSettings } from "./bot-controls.js";

export function registerBotHandlers(
  bot: Bot,
  users: UserService,
  onRestart: () => Promise<void>,
  onShutdown: () => Promise<void>,
): void {
  bot.callbackQuery("admin:bot", (context) => showBotSettings(context, users));
  registerConfirmAction(bot, users, "restart", onRestart);
  registerConfirmAction(bot, users, "shutdown", onShutdown);
}
