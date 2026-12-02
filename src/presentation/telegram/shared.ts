import type { Context } from "grammy";
import type { AuditAction, Language, UserStatus } from "../../domain/user.js";
import { t } from "./i18n.js";
import { logger } from "../../infrastructure/logging/logger.js";

export function isPrivateChat(context: Context): boolean {
  return context.chat?.type === "private";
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
