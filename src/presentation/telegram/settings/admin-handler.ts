import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { adminSettingsKeyboard } from "./keyboards.js";

export function registerSettingsAdminHandler(bot: Bot, users: UserService): void {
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
}
