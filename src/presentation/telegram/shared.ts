import { InlineKeyboard, type Context } from "grammy";
import type { UserService } from "../../application/user-service.js";
import {
  PERMISSIONS,
  type AuditAction,
  type Language,
  type User,
  type UserStatus,
} from "../../domain/user.js";
import { t } from "./i18n.js";
import { logger } from "../../infrastructure/logging/logger.js";

export function isPrivateChat(context: Context): boolean {
  return context.chat?.type === "private";
}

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
      if (users.hasPermission(reviewerId, PERMISSIONS.VERIFICATION_VERIFY)) {
        keyboard.text(t(language, "verify"), `admin:action:verify:${user.telegramId}:pending:0`);
      }
      if (users.hasPermission(reviewerId, PERMISSIONS.VERIFICATION_REJECT)) {
        keyboard.text(t(language, "reject"), `admin:action:reject:${user.telegramId}:pending:0`);
      }
      if (users.hasPermission(reviewerId, PERMISSIONS.USERS_BLOCK)) {
        keyboard.text(t(language, "block"), `admin:action:block:${user.telegramId}:pending:0`);
      }
      if (keyboard.inline_keyboard.length === 0) return;

      const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
      const message = t(language, "newVerificationRequest", {
        name,
        username: user.username ? `@${user.username}` : t(language, "usernameUnavailable"),
        id: user.telegramId,
      });
      await context.api
        .sendMessage(reviewerId, message, { reply_markup: keyboard })
        .catch((error: unknown) => {
          logger.warn("Could not notify verification reviewer", {
            reviewerId,
            telegramId: user.telegramId,
            error: error instanceof Error ? error.message : String(error),
          });
        });
    }),
  );
}

export async function notifyUser(
  context: Context,
  telegramId: number,
  action: AuditAction,
  language: Language = "id",
): Promise<void> {
  const message: Record<AuditAction, string> = {
    verify: t(language, "notificationVerify"),
    reject: t(language, "notificationReject"),
    unverify: t(language, "notificationUnverify"),
    block: t(language, "notificationBlock"),
    unblock: t(language, "notificationUnblock"),
    role_grant: t(language, "notificationRoleGrant"),
    role_revoke: t(language, "notificationRoleRevoke"),
  };
  await context.api.sendMessage(telegramId, message[action]).catch((error: unknown) => {
    logger.warn("Could not notify Telegram user", {
      telegramId,
      action,
      error: error instanceof Error ? error.message : String(error),
    });
  });
}

export function statusMessage(status: UserStatus | null, language: Language = "id"): string {
  switch (status) {
    case "pending":
      return t(language, "statusPendingMessage");
    case "rejected":
      return t(language, "statusRejectedMessage");
    case "blocked":
      return t(language, "statusBlockedMessage");
    case "verified":
      return t(language, "statusVerifiedMessage");
    default:
      return t(language, "start");
  }
}
