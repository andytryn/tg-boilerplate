import type { Bot } from "grammy";
import { InlineKeyboard } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { PERMISSIONS } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { showRoleDetail, showRoles } from "./catalog.js";
import { requestCatalogInput } from "./catalog-input.js";
import { addMainMenuButton, languageFor } from "./shared.js";

export function registerRoleHandlers(bot: Bot, users: UserService): void {
  bot.callbackQuery("admin:roles", (context) => showRoles(context, users));
  bot.callbackQuery("admin:roles:create", (context) => requestCatalogInput(context, users, "role"));
  bot.callbackQuery(/^admin:roles:edit:(\d+)$/, (context) =>
    requestCatalogInput(context, users, "role", Number(context.match[1])),
  );
  bot.callbackQuery(/^admin:roles:delete:(\d+)$/, async (context) => {
    if (
      !context.from ||
      !isPrivateChat(context) ||
      !users.canAccessRoleDetail(context.from.id) ||
      !users.hasPermission(context.from.id, PERMISSIONS.MENU_ROLE_INPUT)
    ) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "rolePermissionManage"),
        show_alert: true,
      });
      return;
    }
    const role = users.findRole(
      context.from.id,
      Number(context.match[1]),
      PERMISSIONS.MENU_ROLE_DETAIL,
    );
    if (!role) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "roleNotFound"),
        show_alert: true,
      });
      return;
    }
    const keyboard = new InlineKeyboard()
      .text(
        t(users.getLanguage(context.from.id), "roleDelete"),
        `admin:roles:delete:confirm:${role.id}`,
      )
      .row()
      .text(t(users.getLanguage(context.from.id), "back"), `admin:roles:detail:${role.id}`);
    addMainMenuButton(keyboard, users.getLanguage(context.from.id));
    await context.editMessageText(t(users.getLanguage(context.from.id), "roleDeleteConfirm"), {
      reply_markup: keyboard,
    });
    await context.answerCallbackQuery();
  });
  bot.callbackQuery(/^admin:roles:delete:confirm:(\d+)$/, async (context) => {
    if (!context.from || !isPrivateChat(context) || !users.canAccessRoleDetail(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "rolePermissionManage"),
        show_alert: true,
      });
      return;
    }
    try {
      users.deleteRole(context.from.id, Number(context.match[1]));
      await showRoles(context, users);
      await context.answerCallbackQuery({ text: t(languageFor(context, users), "catalogDeleted") });
    } catch {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "actionFailed"),
        show_alert: true,
      });
    }
  });
  bot.callbackQuery(/^admin:roles:detail:(\d+)$/, (context) =>
    showRoleDetail(context, users, Number(context.match[1])),
  );
}
