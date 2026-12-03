import type { Context } from "grammy";
import { InlineKeyboard } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { PERMISSIONS, type UserStatus } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import {
  formatAccountDate,
  formatAccountDetailText,
  formatAlignedAccountRows,
  isAssignableRoleName,
} from "./formatting.js";
import { userRoleAssignmentKeyboard } from "./keyboards.js";
import { addMainMenuButton, languageFor, PAGE_SIZE, statusLabel, statusTitle } from "./shared.js";

export async function showUserCategories(context: Context, users: UserService): Promise<void> {
  if (!context.from || !isPrivateChat(context) || !users.canAccessUserMenu(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(languageFor(context, users), "accessDenied"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const keyboard = new InlineKeyboard();
  if (users.canAccessUserList(context.from.id, "verified")) {
    keyboard.text(t(language, "activeUserTitle"), "admin:list:verified:0");
  }
  if (users.canAccessUserList(context.from.id, "pending")) {
    keyboard.text(t(language, "pendingUserTitle"), "admin:pending:0");
  }
  if (users.canAccessUserList(context.from.id, "rejected")) {
    keyboard.row().text(t(language, "rejectedUserTitle"), "admin:list:rejected:0");
  }
  if (users.canAccessUserList(context.from.id, "blocked")) {
    keyboard.text(t(language, "blockedUserTitle"), "admin:list:blocked:0");
  }
  keyboard.row().text(t(language, "back"), "admin:home");
  addMainMenuButton(keyboard, language);
  await context.editMessageText(t(language, "userMenu"), { reply_markup: keyboard });
  await context.answerCallbackQuery();
}
export async function showUserList(
  context: Context,
  users: UserService,
  status: UserStatus,
  page: number,
  answerCallback = true,
): Promise<void> {
  if (
    !context.from ||
    !isPrivateChat(context) ||
    !users.canAccessUserList(context.from.id, status)
  ) {
    await context.answerCallbackQuery({
      text: t(context.from ? users.getLanguage(context.from.id) : "id", "accessDenied"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const total = users.countUsers(context.from.id, status);
  const rows = users.listUsers(context.from.id, status, page * PAGE_SIZE, PAGE_SIZE);
  const keyboard = new InlineKeyboard();
  for (const user of rows) {
    keyboard
      .text(
        `${statusLabel(user.status, language)} · ${user.firstName}`.slice(0, 60),
        `admin:user:${user.telegramId}:${status}:${page}`,
      )
      .row();
  }
  if (page > 0) keyboard.text(t(language, "previous"), `admin:list:${status}:${page - 1}`);
  if ((page + 1) * PAGE_SIZE < total)
    keyboard.text(t(language, "next"), `admin:list:${status}:${page + 1}`);
  keyboard.row().text(t(language, "back"), "admin:users");
  addMainMenuButton(keyboard, language);
  const text =
    total === 0
      ? `${statusTitle(status, language)}\n\n${t(language, "emptyList")}`
      : `${statusTitle(status, language)}\n\n${t(language, "listPage", { page: page + 1, total })}`;
  await context.editMessageText(text, { reply_markup: keyboard });
  if (answerCallback) await context.answerCallbackQuery();
}

export async function showPending(
  context: Context,
  users: UserService,
  page: number,
  answerCallback = true,
): Promise<void> {
  if (
    !context.from ||
    !isPrivateChat(context) ||
    !users.canAccessUserList(context.from.id, "pending")
  ) {
    await context.answerCallbackQuery({
      text: t(context.from ? users.getLanguage(context.from.id) : "id", "accessDenied"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const total = users.countPendingRequests(context.from.id);
  const rows = users.listPendingRequests(context.from.id, page * PAGE_SIZE, PAGE_SIZE);
  const keyboard = new InlineKeyboard();
  for (const user of rows) {
    keyboard
      .text(`⏳ ${user.firstName}`.slice(0, 60), `admin:user:${user.telegramId}:pending:${page}`)
      .row();
  }
  if (page > 0) keyboard.text(t(language, "previous"), `admin:pending:${page - 1}`);
  if ((page + 1) * PAGE_SIZE < total)
    keyboard.text(t(language, "next"), `admin:pending:${page + 1}`);
  keyboard.row().text(t(language, "back"), "admin:users");
  addMainMenuButton(keyboard, language);
  const pendingTitle = statusTitle("pending", language);
  await context.editMessageText(
    total === 0
      ? `${pendingTitle}\n\n${t(language, "noPending")}`
      : `${pendingTitle}\n\n${t(language, "pendingPage", { page: page + 1, total })}\n${t(language, "reviewRequests")}`,
    { reply_markup: keyboard },
  );
  if (answerCallback) await context.answerCallbackQuery();
}

export async function showUserDetail(
  context: Context,
  users: UserService,
  telegramId: number,
  status: UserStatus,
  page: number,
  answerCallback = true,
): Promise<void> {
  if (
    !context.from ||
    !isPrivateChat(context) ||
    !users.canAccessUserList(context.from.id, status) ||
    !users.canAccessUserDetail(context.from.id)
  ) {
    await context.answerCallbackQuery({
      text: t(context.from ? users.getLanguage(context.from.id) : "id", "accessDenied"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const user = users.findByTelegramId(telegramId);
  if (!user || user.status !== status) {
    await context.answerCallbackQuery({ text: t(language, "userMissing"), show_alert: true });
    return;
  }
  const keyboard = new InlineKeyboard();
  if (status === "pending") {
    const canVerify = users.hasPermission(context.from.id, "verification:verify");
    const canReject = users.hasPermission(context.from.id, "verification:reject");
    const canBlock = users.hasPermission(context.from.id, "users:block");
    if (canVerify) {
      keyboard.text(t(language, "verify"), `admin:action:verify:${telegramId}:${status}:${page}`);
    }
    if (canReject) {
      keyboard.text(t(language, "reject"), `admin:action:reject:${telegramId}:${status}:${page}`);
    }
    if (canVerify || canReject) keyboard.row();
    if (canBlock) {
      keyboard.text(
        t(language, "blockAccount"),
        `admin:action:block:${telegramId}:${status}:${page}`,
      );
    }
    if (canReject) {
      keyboard.text(
        t(language, "deleteRequest"),
        `admin:action:delete_request:${telegramId}:${status}:${page}`,
      );
    }
    if (canBlock || canReject) keyboard.row();
  }
  if (status === "verified") {
    keyboard
      .text(t(language, "unverify"), `admin:action:unverify:${telegramId}:${status}:${page}`)
      .text(t(language, "block"), `admin:action:block:${telegramId}:${status}:${page}`)
      .row();
    if (users.canAssignUserRoles(context.from.id) && telegramId !== context.from.id) {
      keyboard.text(t(language, "roleAssign"), `admin:userroles:${telegramId}:${page}`).row();
    }
  }
  if (status === "rejected") {
    keyboard.text(t(language, "block"), `admin:action:block:${telegramId}:${status}:${page}`).row();
  }
  if (status === "blocked") {
    keyboard
      .text(t(language, "unblock"), `admin:action:unblock:${telegramId}:${status}:${page}`)
      .row();
  }
  keyboard.text(
    t(language, "back"),
    status === "pending" ? `admin:pending:${page}` : `admin:list:${status}:${page}`,
  );
  addMainMenuButton(keyboard, language);
  const timeZone = users.getTimeZone(context.from.id);
  const createdAt = formatAccountDate(user.createdAt, timeZone);
  const rows: [string, string][] = [
    [`🆔 ${t(language, "accountId")}`, String(user.telegramId)],
    [`👤 ${t(language, "name")}`, `${user.firstName}${user.lastName ? ` ${user.lastName}` : ""}`],
    [`🔗 ${t(language, "username")}`, user.username ? `@${user.username}` : "—"],
    [`📌 ${t(language, "status")}`, statusLabel(user.status, language)],
    [`🗓️ ${t(language, "created")}`, createdAt],
  ];
  const details = formatAlignedAccountRows(rows);
  const text = formatAccountDetailText(t(language, "accountDetail"), details);
  await context.editMessageText(text, { parse_mode: "HTML", reply_markup: keyboard });
  if (answerCallback) await context.answerCallbackQuery();
}

export async function showUserRoles(
  context: Context,
  users: UserService,
  telegramId: number,
  page: number,
  answerCallback = true,
): Promise<void> {
  if (!context.from || !isPrivateChat(context) || !users.canAssignUserRoles(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(languageFor(context, users), "rolePermissionManage"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const target = users.findByTelegramId(telegramId);
  if (target?.status !== "verified" || telegramId === context.from.id) {
    await context.answerCallbackQuery({
      text: t(language, "roleAssignmentUnavailable"),
      show_alert: true,
    });
    return;
  }
  const assignedRoles = users.listAssignedRoles(context.from.id, telegramId);
  const roles = users
    .listRoles(context.from.id, PERMISSIONS.MENU_USERS)
    .filter((role) => isAssignableRoleName(role.name));
  const keyboard = userRoleAssignmentKeyboard(language, telegramId, page, roles, assignedRoles);
  const title = t(language, "roleAssignmentTitle", { name: target.firstName });
  const text = roles.length === 0 ? `${title}\n\n${t(language, "roleAssignmentEmpty")}` : title;
  await context.editMessageText(text, { reply_markup: keyboard });
  if (answerCallback) await context.answerCallbackQuery();
}
