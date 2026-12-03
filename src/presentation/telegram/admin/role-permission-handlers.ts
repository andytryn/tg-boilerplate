import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { PERMISSIONS } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { showRoleDetail } from "./catalog.js";
import { languageFor } from "./shared.js";

export function registerRolePermissionHandlers(bot: Bot, users: UserService): void {
  bot.callbackQuery(/^admin:roleperm:(\d+):(\d+)$/, async (context) => {
    if (!context.from || !isPrivateChat(context) || !users.canAccessRoleDetail(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "rolePermissionManage"),
        show_alert: true,
      });
      return;
    }
    try {
      const roleId = Number(context.match[1]);
      const permissionId = Number(context.match[2]);
      const role = users.findRole(context.from.id, roleId, PERMISSIONS.MENU_ROLE_DETAIL);
      const permission = users.findPermission(
        context.from.id,
        permissionId,
        PERMISSIONS.MENU_ROLE_DETAIL,
      );
      if (!role || !permission) throw new Error("Unknown role permission.");
      users.setRolePermissionById(
        context.from.id,
        roleId,
        permissionId,
        !role.permissions.includes(permission.name),
      );
      await showRoleDetail(context, users, roleId);
    } catch {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "actionFailed"),
        show_alert: true,
      });
    }
  });
  bot.callbackQuery("admin:permissions:locked", async (context) => {
    await context.answerCallbackQuery({
      text: t(languageFor(context, users), "rolePermissionManage"),
      show_alert: true,
    });
  });
  bot.callbackQuery("admin:roles:locked", async (context) => {
    const language = users.getLanguage(context.from?.id ?? 0);
    await context.answerCallbackQuery({
      text: t(language, "roleLocked"),
      show_alert: true,
    });
  });
}
