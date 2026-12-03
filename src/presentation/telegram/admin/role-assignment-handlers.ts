import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { PERMISSIONS } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { isPrivateChat, notifyUser } from "../shared.js";
import { isAssignableRoleName } from "./formatting.js";
import { languageFor } from "./shared.js";
import { showUserRoles } from "./users.js";

export function registerRoleAssignmentHandlers(bot: Bot, users: UserService): void {
  bot.callbackQuery(/^admin:userroles:(\d+):(\d+)$/, async (context) => {
    await showUserRoles(context, users, Number(context.match[1]), Number(context.match[2]));
  });
  bot.callbackQuery(/^admin:userrole:(\d+):(\d+):(\d+)$/, async (context) => {
    if (!context.from || !isPrivateChat(context) || !users.canAssignUserRoles(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "rolePermissionManage"),
        show_alert: true,
      });
      return;
    }
    const roleId = Number(context.match[1]);
    const telegramId = Number(context.match[2]);
    const page = Number(context.match[3]);
    try {
      const role = users.findRole(context.from.id, roleId, PERMISSIONS.MENU_USERS);
      if (!role || !isAssignableRoleName(role.name)) throw new Error("Role cannot be assigned.");
      const enabled = !users.listAssignedRoles(context.from.id, telegramId).includes(roleId);
      users.assignRole(context.from.id, telegramId, roleId);
      await notifyUser(
        context,
        telegramId,
        enabled ? "role_grant" : "role_revoke",
        users.getLanguage(telegramId),
        role.name,
      );
      await showUserRoles(context, users, telegramId, page, false);
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "roleAssigned", {
          id: telegramId,
          role: role.name,
          action: enabled
            ? t(languageFor(context, users), "granted")
            : t(languageFor(context, users), "revoked"),
        }),
      });
    } catch {
      await context.answerCallbackQuery({
        text: t(languageFor(context, users), "actionFailed"),
        show_alert: true,
      });
    }
  });
}
