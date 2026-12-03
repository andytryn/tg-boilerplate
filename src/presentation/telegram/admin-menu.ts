import type { Context } from "grammy";
import { type Bot, InlineKeyboard } from "grammy";
import type { UserService } from "../../application/user-service.js";
import { PERMISSIONS, type ModerationAction, type UserStatus } from "../../domain/user.js";
import { type TranslationKey, t } from "./i18n.js";
import { isPrivateChat, notifyUser } from "./shared.js";

const PAGE_SIZE = 5;

export function isAssignableRoleName(roleName: string): boolean {
  return roleName !== "super_admin" && roleName !== "users";
}

interface PendingCatalogInput {
  chatId: number;
  messageId: number;
  kind: "role" | "permission";
  id?: number;
}

const pendingCatalogInputs = new Map<number, PendingCatalogInput>();

export function cancelPendingAdminInput(telegramId: number): boolean {
  return pendingCatalogInputs.delete(telegramId);
}

async function requestCatalogInput(
  context: Context,
  users: UserService,
  kind: "role" | "permission",
  id?: number,
): Promise<void> {
  const canManageCatalog =
    kind === "role"
      ? users.canAccessRoleMenu(context.from?.id ?? 0) &&
        (id === undefined || users.canAccessRoleDetail(context.from?.id ?? 0)) &&
        users.hasPermission(context.from?.id ?? 0, PERMISSIONS.MENU_ROLE_INPUT)
      : users.canAccessPermissionMenu(context.from?.id ?? 0) &&
        (id === undefined || users.canAccessPermissionDetail(context.from?.id ?? 0)) &&
        users.hasPermission(context.from?.id ?? 0, PERMISSIONS.MENU_PERMISSION_INPUT);
  if (!context.from || !isPrivateChat(context) || !canManageCatalog) {
    await context.answerCallbackQuery({
      text: t(languageFor(context, users), "rolePermissionManage"),
      show_alert: true,
    });
    return;
  }
  const message = context.callbackQuery?.message;
  if (!message) {
    await context.answerCallbackQuery({ show_alert: true });
    return;
  }
  pendingCatalogInputs.set(context.from.id, {
    chatId: message.chat.id,
    messageId: message.message_id,
    kind,
    ...(id === undefined ? {} : { id }),
  });
  const language = users.getLanguage(context.from.id);
  await context.reply(t(language, kind === "role" ? "roleInputPrompt" : "permissionInputPrompt"), {
    reply_markup: { force_reply: true, selective: true },
  });
  await context.answerCallbackQuery();
}

export function parseCatalogInput(text: string): { name: string; description: string } | null {
  const [name, ...descriptionLines] = text.trim().split(/\r?\n/);
  const description = descriptionLines
    .map((line) => line.trim())
    .join("\n")
    .trim();
  if (!name || !description) return null;
  return { name: name.trim(), description };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

export function formatAlignedAccountRows(rows: [string, string][]): string {
  const displayWidth = (value: string): number =>
    [...value].reduce((width, character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      if (codePoint === 0xfe0e || codePoint === 0xfe0f || codePoint === 0x200d) return width;
      return width + (codePoint > 0x2e7f ? 2 : 1);
    }, 0);
  const labelWidth = Math.max(...rows.map(([label]) => displayWidth(label)));
  return rows
    .map(([label, value]) => {
      const padding = " ".repeat(labelWidth - displayWidth(label) + 4);
      const cleanValue = value.replace(/[\r\n\t]+/g, " ").trim();
      return `${label}${padding}${cleanValue}`;
    })
    .join("\n");
}

export function formatAccountDetailText(title: string, details: string): string {
  return `${title}\n\n<pre>${escapeHtml(details)}</pre>`;
}

export function formatPermissionEntries(
  entries: { permission: string; description: string; roles: string }[],
): string[] {
  return entries.map(({ permission, description, roles }) =>
    [`🔑 ${permission}`, `   ${description}`, `   👥 ${roles}`].map(escapeHtml).join("\n"),
  );
}

export function formatAccountDate(timestamp: string, timeZone: string): string {
  const date = new Date(timestamp);
  const localDate = new Intl.DateTimeFormat("id-ID", {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  const localTime = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(date);
  const zone = new Intl.DateTimeFormat("id-ID", {
    timeZone,
    timeZoneName: "short",
  })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;
  return `${localDate} - ${localTime} ${zone ?? timeZone}`;
}

function languageFor(context: Context, users: UserService): "id" | "en" {
  return context.from ? users.getLanguage(context.from.id) : "id";
}

function addMainMenuButton(keyboard: InlineKeyboard, language: "id" | "en"): InlineKeyboard {
  return keyboard.row().text(t(language, "home"), "menu:home");
}

function statusLabel(status: UserStatus, language: "id" | "en"): string {
  const key = {
    pending: "statusPending",
    verified: "statusVerified",
    rejected: "statusRejected",
    blocked: "statusBlocked",
  }[status] as TranslationKey;
  return t(language, key) as string;
}

function statusTitle(status: UserStatus, language: "id" | "en"): string {
  const key = {
    pending: "pendingTitle",
    verified: "activeTitle",
    rejected: "rejectedTitle",
    blocked: "blockedTitle",
  }[status] as TranslationKey;
  return t(language, key) as string;
}

async function showUserCategories(context: Context, users: UserService): Promise<void> {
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

async function showRoles(context: Context, users: UserService): Promise<void> {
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

async function showRoleDetail(context: Context, users: UserService, roleId: number): Promise<void> {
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

export function permissionTranslationKey(
  permission: string,
):
  | "permissionRead"
  | "permissionVerify"
  | "permissionReject"
  | "permissionBlock"
  | "permissionRoles" {
  switch (permission) {
    case "verification:read":
      return "permissionRead";
    case "verification:verify":
      return "permissionVerify";
    case "verification:reject":
      return "permissionReject";
    case "users:block":
      return "permissionBlock";
    default:
      return "permissionRoles";
  }
}

async function showPermissions(context: Context, users: UserService): Promise<void> {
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

async function showAdminHome(context: Context, users: UserService): Promise<void> {
  if (!context.from || !isPrivateChat(context) || !users.canAccessAdminPanel(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(context.from ? users.getLanguage(context.from.id) : "id", "accessDenied"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const keyboard = adminHomeKeyboard(language, {
    users: users.canAccessUserMenu(context.from.id),
    roles: users.canAccessRoleMenu(context.from.id),
    permissions: users.canAccessPermissionMenu(context.from.id),
    bot: users.canAccessBotMenu(context.from.id),
  });
  await context.editMessageText(t(language, "adminHome"), { reply_markup: keyboard });
  await context.answerCallbackQuery();
}

async function showUserList(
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

async function showPending(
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

async function showUserDetail(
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

async function showUserRoles(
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
  await context.editMessageText(t(language, "roleAssignmentTitle", { name: target.firstName }), {
    reply_markup: keyboard,
  });
  if (answerCallback) await context.answerCallbackQuery();
}

async function showBotSettings(context: Context, users: UserService): Promise<void> {
  if (!context.from || !isPrivateChat(context) || !users.canAccessBotMenu(context.from.id)) {
    await context.answerCallbackQuery({
      text: t(context.from ? users.getLanguage(context.from.id) : "id", "onlySuperAdmin"),
      show_alert: true,
    });
    return;
  }
  const language = users.getLanguage(context.from.id);
  const keyboard = new InlineKeyboard();
  if (users.hasPermission(context.from.id, "bot:restart")) {
    keyboard.text(t(language, "restart"), "admin:restart");
  }
  if (users.hasPermission(context.from.id, "bot:shutdown")) {
    keyboard.text(t(language, "shutdown"), "admin:shutdown");
  }
  keyboard.row().text(t(language, "back"), "admin:home");
  addMainMenuButton(keyboard, language);
  await context.editMessageText(t(language, "botSettingsTitle"), { reply_markup: keyboard });
  await context.answerCallbackQuery();
}

function registerConfirmAction(
  bot: Bot,
  users: UserService,
  action: "restart" | "shutdown",
  callback: () => Promise<void>,
): void {
  const canPerformAction = (telegramId: number): boolean => {
    try {
      users.requireBotAction(telegramId, action);
      return true;
    } catch {
      return false;
    }
  };
  bot.callbackQuery(`admin:${action}`, async (context) => {
    if (!context.from || !isPrivateChat(context) || !canPerformAction(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "onlySuperAdmin"),
        show_alert: true,
      });
      return;
    }
    const language = users.getLanguage(context.from.id);
    const isRestart = action === "restart";
    const keyboard = new InlineKeyboard()
      .text(
        isRestart ? t(language, "confirmRestart") : t(language, "confirmShutdown"),
        `admin:${action}:confirm`,
      )
      .row()
      .text(t(language, "back"), "admin:bot");
    addMainMenuButton(keyboard, language);
    await context.editMessageText(isRestart ? t(language, "confirm") : t(language, "confirmStop"), {
      reply_markup: keyboard,
    });
    await context.answerCallbackQuery();
  });
  bot.callbackQuery(`admin:${action}:confirm`, async (context) => {
    if (!context.from || !isPrivateChat(context) || !canPerformAction(context.from.id)) {
      await context.answerCallbackQuery({
        text: t(context.from ? users.getLanguage(context.from.id) : "id", "onlySuperAdmin"),
        show_alert: true,
      });
      return;
    }
    const language = users.getLanguage(context.from.id);
    await context.editMessageText(
      action === "restart" ? t(language, "restarting") : t(language, "shuttingDown"),
    );
    await context.answerCallbackQuery();
    setTimeout(() => {
      void callback();
    }, 100);
  });
}

export function registerAdminMenu(
  bot: Bot,
  users: UserService,
  onRestart: () => Promise<void>,
  onShutdown: () => Promise<void>,
): void {
  bot.on("message:text", async (context, next) => {
    const telegramId = context.from?.id;
    if (!telegramId || !isPrivateChat(context)) return next();
    const pending = pendingCatalogInputs.get(telegramId);
    if (!pending || context.message.text.startsWith("/")) return next();
    const language = users.getLanguage(telegramId);
    const authorized =
      pending.kind === "role"
        ? users.canAccessRoleMenu(telegramId) &&
          (pending.id === undefined || users.canAccessRoleDetail(telegramId)) &&
          users.hasPermission(telegramId, PERMISSIONS.MENU_ROLE_INPUT)
        : users.canAccessPermissionMenu(telegramId) &&
          (pending.id === undefined || users.canAccessPermissionDetail(telegramId)) &&
          users.hasPermission(telegramId, PERMISSIONS.MENU_PERMISSION_INPUT);
    if (!authorized) {
      pendingCatalogInputs.delete(telegramId);
      await context.reply(t(language, "rolePermissionManage"));
      return;
    }
    const input = parseCatalogInput(context.message.text);
    if (!input) {
      await context.reply(t(language, "catalogInputInvalid"));
      return;
    }
    try {
      if (pending.kind === "role") {
        if (pending.id === undefined) users.createRole(telegramId, input.name, input.description);
        else users.updateRole(telegramId, pending.id, input.name, input.description);
      } else if (pending.id === undefined) {
        users.createPermission(telegramId, input.name, input.description);
      } else {
        users.updatePermission(telegramId, pending.id, input.name, input.description);
      }
      pendingCatalogInputs.delete(telegramId);
      await context.api.editMessageText(
        pending.chatId,
        pending.messageId,
        t(language, "catalogSaved"),
        {
          reply_markup: addMainMenuButton(
            new InlineKeyboard().text(
              t(language, pending.kind === "role" ? "roleMenu" : "permissionMenu"),
              pending.kind === "role" ? "admin:roles" : "admin:permissions",
            ),
            language,
          ),
        },
      );
      await context.reply(t(language, "catalogSaved"));
    } catch {
      await context.reply(t(language, "catalogInputInvalid"));
    }
  });
  bot.callbackQuery("admin:home", (context) => showAdminHome(context, users));
  bot.callbackQuery("admin:users", (context) => showUserCategories(context, users));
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
  bot.callbackQuery(/^admin:list:(verified|rejected|blocked):(\d+)$/, async (context) => {
    const status = String(context.match[1]) as Exclude<UserStatus, "pending">;
    await showUserList(context, users, status, Number(context.match[2]));
  });
  bot.callbackQuery(/^admin:pending:(\d+)$/, (context) =>
    showPending(context, users, Number(context.match[1])),
  );
  bot.callbackQuery(
    /^admin:user:(\d+):(pending|verified|rejected|blocked):(\d+)$/,
    async (context) => {
      await showUserDetail(
        context,
        users,
        Number(context.match[1]),
        String(context.match[2]) as UserStatus,
        Number(context.match[3]),
      );
    },
  );
  bot.callbackQuery(
    /^admin:action:(verify|reject|unverify|block|unblock|delete_request):(\d+):(pending|verified|rejected|blocked):(\d+)$/,
    async (context) => {
      if (
        !context.from ||
        !users.canAccessUserMenu(context.from.id) ||
        !users.canAccessAdminPanel(context.from.id)
      ) {
        await context.answerCallbackQuery({
          text: t(languageFor(context, users), "accessDenied"),
          show_alert: true,
        });
        return;
      }
      const action = String(context.match[1]) as ModerationAction;
      const telegramId = Number(context.match[2]);
      const requestedStatus = String(context.match[3]) as UserStatus;
      const page = Number(context.match[4]);
      const language = users.getLanguage(context.from.id);
      try {
        const permissionByAction = {
          verify: "verification:verify",
          reject: "verification:reject",
          unverify: "verification:verify",
          block: "users:block",
          unblock: "users:block",
          delete_request: "verification:reject",
        } as const;
        users.requirePermission(context.from.id, permissionByAction[action]);
        const currentUser = users.findByTelegramId(telegramId);
        if (
          !currentUser ||
          currentUser.status !== requestedStatus ||
          (action === "delete_request" && !users.hasPendingVerificationRequest(telegramId))
        ) {
          throw new Error("User state changed; reopen the account details.");
        }
        const updatedUser = users.moderate(context.from.id, telegramId, action);
        if (!updatedUser) throw new Error(t(language, "userMissing"));
        if (action !== "delete_request") {
          await notifyUser(context, telegramId, action, users.getLanguage(telegramId));
        }
        if (action === "verify" || action === "reject" || action === "delete_request") {
          await showPending(context, users, page, false);
        } else if (updatedUser.status !== requestedStatus) {
          await showUserList(context, users, requestedStatus, page, false);
        } else {
          await showUserDetail(context, users, telegramId, updatedUser.status, page, false);
        }
        const resultMessage = {
          verify: t(language, "actionVerifyDone", { id: telegramId }),
          reject: t(language, "actionRejectDone", { id: telegramId }),
          unverify: t(language, "actionUnverifyDone", { id: telegramId }),
          block: t(language, "actionBlockDone", { id: telegramId }),
          unblock: t(language, "actionUnblockDone", { id: telegramId }),
          delete_request: t(language, "actionDeleteRequestDone", { id: telegramId }),
        }[action];
        await context.answerCallbackQuery({ text: resultMessage });
      } catch {
        await context.answerCallbackQuery({ text: t(language, "actionDenied"), show_alert: true });
      }
    },
  );
  bot.callbackQuery("admin:bot", (context) => showBotSettings(context, users));
  registerConfirmAction(bot, users, "restart", onRestart);
  registerConfirmAction(bot, users, "shutdown", onShutdown);
}
