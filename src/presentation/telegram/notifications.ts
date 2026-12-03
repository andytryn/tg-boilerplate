import { InlineKeyboard, type Context } from "grammy";
import type { UserService } from "../../application/user-service.js";
import { PERMISSIONS, type AuditAction, type Language, type User } from "../../domain/user.js";
import { logger } from "../../infrastructure/logging/logger.js";
import { t } from "./i18n.js";
import { escapeHtml, formatAlignedAccountRows } from "./telegram-formatting.js";
import { safeTelegramErrorDetails } from "./telegram-error.js";

export async function notifyVerificationReviewers(
  context: Context,
  users: UserService,
  user: User,
): Promise<void> {
  const reviewers = users.listVerificationReviewers();
  await Promise.all(
    reviewers.map(async (reviewerId) => {
      const language = users.getLanguage(reviewerId);
      const keyboard = new InlineKeyboard();
      const canVerify = users.hasPermission(reviewerId, PERMISSIONS.VERIFICATION_VERIFY);
      const canReject = users.hasPermission(reviewerId, PERMISSIONS.VERIFICATION_REJECT);
      const canBlock = users.hasPermission(reviewerId, PERMISSIONS.USERS_BLOCK);
      const canDeleteRequest = users.hasPermission(reviewerId, PERMISSIONS.VERIFICATION_REJECT);
      if (canVerify) {
        keyboard.text(t(language, "verify"), `admin:action:verify:${user.telegramId}:pending:0`);
      }
      if (canReject) {
        keyboard.text(t(language, "reject"), `admin:action:reject:${user.telegramId}:pending:0`);
      }
      if (canVerify || canReject) keyboard.row();
      if (canBlock) {
        keyboard.text(
          t(language, "blockAccount"),
          `admin:action:block:${user.telegramId}:pending:0`,
        );
      }
      if (canDeleteRequest) {
        keyboard.text(
          t(language, "deleteRequest"),
          `admin:action:delete_request:${user.telegramId}:pending:0`,
        );
      }
      if (!canVerify && !canReject && !canBlock && !canDeleteRequest) return;

      const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
      const details = formatAlignedAccountRows([
        [`👤 ${t(language, "name")}:`, name],
        [
          `🔗 ${t(language, "username")}:`,
          user.username ? `@${user.username}` : t(language, "usernameUnavailable"),
        ],
        [`🆔 ${t(language, "accountId")}:`, String(user.telegramId)],
      ]);
      const message = `${t(language, "verificationRequestTitle")}\n\n<pre>${escapeHtml(details)}</pre>\n\n${t(language, "verificationRequestPrompt")}`;
      await context.api
        .sendMessage(reviewerId, message, { parse_mode: "HTML", reply_markup: keyboard })
        .catch((error: unknown) => {
          logger.warn("Could not notify verification reviewer", {
            reviewerId,
            telegramId: user.telegramId,
            ...safeTelegramErrorDetails(error),
          });
        });
    }),
  );
}

type UserNotificationAction = Exclude<AuditAction, "delete_request">;

export function roleNotificationMessage(
  action: "role_grant" | "role_revoke",
  roleName: string,
  language: Language,
): string {
  return t(language, action === "role_grant" ? "notificationRoleGrant" : "notificationRoleRevoke", {
    role: roleName,
  });
}

export async function notifyUser(
  context: Context,
  telegramId: number,
  action: UserNotificationAction,
  language: Language = "id",
  roleName?: string,
): Promise<void> {
  const message: Record<UserNotificationAction, string> = {
    verify: t(language, "notificationVerify"),
    reject: t(language, "notificationReject"),
    unverify: t(language, "notificationUnverify"),
    block: t(language, "notificationBlock"),
    unblock: t(language, "notificationUnblock"),
    role_grant: roleNotificationMessage("role_grant", roleName ?? "role", language),
    role_revoke: roleNotificationMessage("role_revoke", roleName ?? "role", language),
  };
  await context.api.sendMessage(telegramId, message[action]).catch((error: unknown) => {
    logger.warn("Could not notify Telegram user", {
      telegramId,
      action,
      ...safeTelegramErrorDetails(error),
    });
  });
}
