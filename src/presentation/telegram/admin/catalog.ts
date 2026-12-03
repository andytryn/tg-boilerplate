import type { Context } from "grammy";
import { InlineKeyboard } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { PERMISSIONS } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { isAssignableRoleName } from "./formatting.js";
import { addMainMenuButton, languageFor } from "./shared.js";

export async function showRoles(context: Context, users: UserService): Promise<void> {
  if (!context.from || !isPrivateChat(context) || !users.canAccessRoleMenu(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(languageFor(context, users), "rolePermissionManage"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const roles = users.listRoles(context.from.id);
  const keyboard = new InlineKeyboard();
  for (const role of roles) {
    keyboard
      .text(
        `${role.name === "super_admin" ? "👑" : "🎭"} ${role.name} · ${users.countRoleMembers(context.from.id, role.id)}`,
        users.canAccessRoleDetail(context.from.id)
          ? `admin:roles:detail:${role.id}`
          : "admin:roles:locked",
      )
      .row();
  }
  if (users.hasPermission(context.from.id, PERMISSIONS.MENU_ROLE_INPUT)) {
    keyboard.text(t(language, "roleCreate"), "admin:roles:create").row();
  }
  keyboard.text(t(language, "back"), "admin:home");
  addMainMenuButton(keyboard, language);
  const text =
    roles.length === 0
      ? `${t(language, "rolesTitle")}\n\n${t(language, "roleEmpty")}`
      : t(language, "rolesTitle");
  await context.editMessageText(text, { reply_markup: keyboard });
  await context.answerCallbackQuery();
}

export async function showRoleDetail(
  context: Context,
  users: UserService,
  roleId: number,
): Promise<void> {
  if (!context.from || !isPrivateChat(context) || !users.canAccessRoleDetail(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(languageFor(context, users), "rolePermissionManage"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const role = users.findRole(context.from.id, roleId, PERMISSIONS.MENU_ROLE_DETAIL);
  if (!role) {
    await context.answerCallbackQuery({ text: t(language, "roleNotFound"), show_alert: true });
    return;
  }
  const keyboard = new InlineKeyboard();
  for (const permission of users.listPermissions(context.from.id, PERMISSIONS.MENU_ROLE_DETAIL)) {
    keyboard
      .text(
        `${role.permissions.includes(permission.name) ? "✅" : "▫️"} ${permission.name}`.slice(
          0,
          60,
        ),
        !isAssignableRoleName(role.name)
          ? "admin:roles:locked"
          : `admin:roleperm:${role.id}:${permission.id}`,
      )
      .row();
  }
  if (
    isAssignableRoleName(role.name) &&
    users.hasPermission(context.from.id, PERMISSIONS.MENU_ROLE_INPUT)
  ) {
    keyboard
      .text(t(language, "roleEdit"), `admin:roles:edit:${role.id}`)
      .text(t(language, "roleDelete"), `admin:roles:delete:${role.id}`)
      .row();
  }
  keyboard.text(t(language, "back"), "admin:roles");
  addMainMenuButton(keyboard, language);
  const count = users.countRoleMembers(context.from.id, role.id, PERMISSIONS.MENU_ROLE_DETAIL);
  await context.editMessageText(
    t(language, "roleDetail", {
      role: role.name,
      description: `${role.description}\n${t(language, "roleMemberCount", { count })}`,
    }),
    { reply_markup: keyboard },
  );
  await context.answerCallbackQuery();
}
export async function showPermissions(context: Context, users: UserService): Promise<void> {
  if (!context.from || !isPrivateChat(context) || !users.canAccessPermissionMenu(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(languageFor(context, users), "rolePermissionManage"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const permissions = users.listPermissions(context.from.id);
  const keyboard = new InlineKeyboard();
  for (const permission of permissions) {
    keyboard
      .text(
        permission.name,
        users.canAccessPermissionDetail(context.from.id)
          ? `admin:permissions:detail:${permission.id}`
          : "admin:permissions:locked",
      )
      .row();
  }
  if (users.hasPermission(context.from.id, PERMISSIONS.MENU_PERMISSION_INPUT)) {
    keyboard.text(t(language, "permissionCreate"), "admin:permissions:create").row();
  }
  keyboard.text(t(language, "back"), "admin:home");
  addMainMenuButton(keyboard, language);
  await context.editMessageText(
    `${t(language, "permissionCrudTitle")}\n\n${permissions.map((item) => `${item.name} — ${item.description}`).join("\n")}`,
    { reply_markup: keyboard },
  );
  await context.answerCallbackQuery();
}
