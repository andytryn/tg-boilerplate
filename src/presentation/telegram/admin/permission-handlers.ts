import type { Bot } from "grammy";
import { InlineKeyboard } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { PERMISSIONS } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { showPermissions } from "./catalog.js";
import { requestCatalogInput } from "./catalog-input.js";
import { addMainMenuButton, languageFor } from "./shared.js";

export function registerPermissionHandlers(bot: Bot, users: UserService): void {
  bot.callbackQuery("admin:permissions", (context) => showPermissions(context, users));
  bot.callbackQuery("admin:permissions:create", (context) =>
    requestCatalogInput(context, users, "permission"),
  );
  bot.callbackQuery(/^admin:permissions:edit:(\d+)$/, (context) =>
    requestCatalogInput(context, users, "permission", Number(context.match[1])),
  );
  bot.callbackQuery(/^admin:permissions:detail:(\d+)$/, async (context) => {
    if (
      !context.from ||
      !isPrivateChat(context) ||
      !users.canAccessPermissionDetail(context.from.id)
    ) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "rolePermissionManage"),
        show_alert: true,
      });
      return;
    }
    const permission = users.findPermission(
      context.from.id,
      Number(context.match[1]),
      PERMISSIONS.MENU_PERMISSION_DETAIL,
    );
    if (!permission) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "actionFailed"),
        show_alert: true,
      });
      return;
    }
    const builtIn = (Object.values(PERMISSIONS) as string[]).includes(permission.name);
    const keyboard = new InlineKeyboard();
    if (!builtIn && users.hasPermission(context.from.id, PERMISSIONS.MENU_PERMISSION_INPUT)) {
      keyboard
        .text(
          t(users.getLanguage(context.from.id), "permissionEdit"),
          `admin:permissions:edit:${permission.id}`,
        )
        .text(
          t(users.getLanguage(context.from.id), "permissionDelete"),
          `admin:permissions:delete:${permission.id}`,
        )
        .row();
    }
    keyboard.text(t(users.getLanguage(context.from.id), "back"), "admin:permissions");
    addMainMenuButton(keyboard, users.getLanguage(context.from.id));
    await context.editMessageText(`${permission.name}\n\n${permission.description}`, {
      reply_markup: keyboard,
    });
    await context.answerCallbackQuery();
  });
  bot.callbackQuery(/^admin:permissions:delete:(\d+)$/, async (context) => {
    if (
      !context.from ||
      !isPrivateChat(context) ||
      !users.canAccessPermissionDetail(context.from.id) ||
      !users.hasPermission(context.from.id, PERMISSIONS.MENU_PERMISSION_INPUT)
    ) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "rolePermissionManage"),
        show_alert: true,
      });
      return;
    }
    const permissionId = Number(context.match[1]);
    const keyboard = new InlineKeyboard()
      .text(
        t(users.getLanguage(context.from.id), "permissionDelete"),
        `admin:permissions:delete:confirm:${permissionId}`,
      )
      .row()
      .text(
        t(users.getLanguage(context.from.id), "back"),
        `admin:permissions:detail:${permissionId}`,
      );
    addMainMenuButton(keyboard, users.getLanguage(context.from.id));
    await context.editMessageText(
      t(users.getLanguage(context.from.id), "permissionDeleteConfirm"),
      { reply_markup: keyboard },
    );
    await context.answerCallbackQuery();
  });
  bot.callbackQuery(/^admin:permissions:delete:confirm:(\d+)$/, async (context) => {
    if (
      !context.from ||
      !isPrivateChat(context) ||
      !users.canAccessPermissionDetail(context.from.id) ||
      !users.hasPermission(context.from.id, PERMISSIONS.MENU_PERMISSION_INPUT)
    ) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "rolePermissionManage"),
        show_alert: true,
      });
      return;
    }
    try {
      users.deletePermission(context.from.id, Number(context.match[1]));
      await showPermissions(context, users);
      await context.answerCallbackQuery({ text: t(languageFor(context, users), "catalogDeleted") });
    } catch {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "actionFailed"),
        show_alert: true,
      });
    }
  });
}
