import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { registerBotHandlers } from "./bot-handlers.js";
import { registerCatalogHandlers } from "./catalog-handlers.js";
import { cancelPendingAdminInput, registerCatalogInputHandler } from "./catalog-input.js";
import { registerAdminHomeHandlers } from "./home-handlers.js";
import { registerUserHandlers } from "./user-handlers.js";

export { cancelPendingAdminInput };

export function registerAdminMenu(
  bot: Bot,
  users: UserService,
  onRestart: () => Promise<void>,
  onShutdown: () => Promise<void>,
): void {
  registerCatalogInputHandler(bot, users);
  registerAdminHomeHandlers(bot, users);
  registerUserHandlers(bot, users);
  registerCatalogHandlers(bot, users);
  registerBotHandlers(bot, users, onRestart, onShutdown);
}
