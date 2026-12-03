import type { Bot, Context } from "grammy";
import { InlineKeyboard } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { PERMISSIONS } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { isPrivateChat } from "../shared.js";
import { parseCatalogInput } from "./formatting.js";
import { addMainMenuButton, languageFor } from "./shared.js";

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

export async function requestCatalogInput(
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

export function registerCatalogInputHandler(bot: Bot, users: UserService): void {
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
}
