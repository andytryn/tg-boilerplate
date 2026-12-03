import type { Context } from "grammy";
import type { Language, UserStatus } from "../../domain/user.js";
import { t } from "./i18n.js";

export { escapeHtml, formatAlignedAccountRows } from "./telegram-formatting.js";
export {
  notifyUser,
  notifyVerificationReviewers,
  roleNotificationMessage,
} from "./notifications.js";

export function isPrivateChat(context: Context): boolean {
  return context.chat?.type === "private";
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
