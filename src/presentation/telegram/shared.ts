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

export function escapeHtml(value: string): string {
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
      const padding = " ".repeat(labelWidth - displayWidth(label) + 2);
      const cleanValue = value.replace(/[\r\n\t]+/g, " ").trim();
      return `${label}${padding}${cleanValue}`;
    })
    .join("\n");
}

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
      const canVerify = users.hasPermission(reviewerId, PERMISSIONS.VERIFICATION_VERIFY);
      const canReject = users.hasPermission(reviewerId, PERMISSIONS.VERIFICATION_REJECT);
      if (canVerify) {
        keyboard.text(t(language, "verify"), `admin:action:verify:${user.telegramId}:pending:0`);
      }
      if (canReject) {
        keyboard.text(t(language, "reject"), `admin:action:reject:${user.telegramId}:pending:0`);
      }
      if (canVerify || canReject) keyboard.row();
      if (users.hasPermission(reviewerId, PERMISSIONS.USERS_BLOCK)) {
        keyboard.text(
          t(language, "blockAccount"),
          `admin:action:block:${user.telegramId}:pending:0`,
        );
      }
      if (users.hasPermission(reviewerId, PERMISSIONS.VERIFICATION_REJECT)) {
        keyboard.text(
          t(language, "deleteRequest"),
          `admin:action:delete_request:${user.telegramId}:pending:0`,
        );
      }
      if (keyboard.inline_keyboard.length === 0) return;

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
            error: error instanceof Error ? error.message : String(error),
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
