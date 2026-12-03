import type { Context, InlineKeyboard } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import type { UserStatus } from "../../../domain/user.js";
import { type TranslationKey, t } from "../i18n.js";

export const PAGE_SIZE = 5;

export function languageFor(context: Context, users: UserService): "id" | "en" {
  return context.from ? users.getLanguage(context.from.id) : "id";
}

export function addMainMenuButton(keyboard: InlineKeyboard, language: "id" | "en"): InlineKeyboard {
  return keyboard.row().text(t(language, "home"), "menu:home");
}

export function statusLabel(status: UserStatus, language: "id" | "en"): string {
  const key = {
    pending: "statusPending",
    verified: "statusVerified",
    rejected: "statusRejected",
    blocked: "statusBlocked",
  }[status] as TranslationKey;
  return t(language, key) as string;
}

export function statusTitle(status: UserStatus, language: "id" | "en"): string {
  const key = {
    pending: "pendingTitle",
    verified: "activeTitle",
    rejected: "rejectedTitle",
    blocked: "blockedTitle",
  }[status] as TranslationKey;
  return t(language, key) as string;
}
