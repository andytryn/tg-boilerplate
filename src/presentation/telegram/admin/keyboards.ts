import { InlineKeyboard } from "grammy";
import { t } from "../i18n.js";
import { addMainMenuButton } from "./shared.js";

export function userRoleAssignmentKeyboard(
  language: "id" | "en",
  telegramId: number,
  page: number,
  roles: { id: number; name: string }[],
  assignedRoleIds: number[],
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const role of roles) {
    const assigned = assignedRoleIds.includes(role.id);
    keyboard
      .text(
        `${assigned ? "✅" : "➕"} ${role.name}`.slice(0, 60),
        `admin:userrole:${role.id}:${telegramId}:${page}`,
      )
      .row();
  }
  keyboard.text(t(language, "back"), `admin:user:${telegramId}:verified:${page}`);
  return addMainMenuButton(keyboard, language);
}

export function adminHomeKeyboard(
  language: "id" | "en",
  access: { users: boolean; roles: boolean; permissions: boolean; bot: boolean },
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  if (access.users) keyboard.text(t(language, "adminUsers"), "admin:users");
  if (access.roles) keyboard.row().text(t(language, "roleMenu"), "admin:roles");
  if (access.permissions) keyboard.text(t(language, "permissionMenu"), "admin:permissions");
  if (access.bot) keyboard.row().text(t(language, "botSettings"), "admin:bot");
  return keyboard
    .row()
    .text(t(language, "backSettings"), "settings:open")
    .row()
    .text(t(language, "home"), "menu:home");
}
