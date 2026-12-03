import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { showAdminHome } from "./home.js";
import { showUserCategories } from "./users.js";

export function registerAdminHomeHandlers(bot: Bot, users: UserService): void {
  bot.callbackQuery("admin:home", (context) => showAdminHome(context, users));
  bot.callbackQuery("admin:users", (context) => showUserCategories(context, users));
}
