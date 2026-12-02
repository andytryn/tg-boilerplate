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
    verify:
      language === "id"
        ? "✅ Akun Anda telah disetujui. Kirim /start untuk membuka menu bot."
        : "✅ Your account has been approved. Send /start to open the bot menu.",
    reject:
      language === "id"
        ? "❌ Permintaan akun Anda belum disetujui. Hubungi admin jika Anda memerlukan informasi lebih lanjut."
        : "❌ Your account request was not approved. Contact an administrator if you need more information.",
    unverify:
      language === "id"
        ? "⏳ Verifikasi akun Anda telah dicabut dan akses ditangguhkan."
        : "⏳ Your account verification has been revoked and access suspended.",
    block:
      language === "id"
        ? "🚫 Akses bot Anda telah dinonaktifkan oleh admin."
        : "🚫 Your bot access has been disabled by an administrator.",
    unblock:
      language === "id"
        ? "↩️ Blokir akun Anda telah dicabut. Akses akan tersedia setelah admin memverifikasi ulang akun Anda."
        : "↩️ Your account was unblocked. Access will be restored after an administrator verifies it again.",
    role_grant:
      language === "id"
        ? "✅ Role moderator telah diberikan."
        : "✅ The moderator role has been granted.",
    role_revoke:
      language === "id"
        ? "ℹ️ Role moderator Anda telah dicabut."
        : "ℹ️ Your moderator role has been revoked.",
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
      return language === "id"
        ? [
            "⏳ AKUN MENUNGGU PERSETUJUAN",
            "━━━━━━━━━━━━━━━━━━━━",
            "Permintaan Anda sudah tercatat.",
            "Akses akan tersedia setelah admin menyetujui akun Anda.",
          ].join("\n")
        : [
            "⏳ ACCOUNT PENDING APPROVAL",
            "━━━━━━━━━━━━━━━━━━━━",
            "Your request has been recorded.",
            "Access will be available after an administrator approves your account.",
          ].join("\n");
    case "rejected":
      return language === "id"
        ? [
            "❌ PERMINTAAN BELUM DISETUJUI",
            "━━━━━━━━━━━━━━━━━━━━",
            "Admin belum menyetujui permintaan akun Anda.",
            "Hubungi admin jika Anda memerlukan informasi lebih lanjut.",
          ].join("\n")
        : [
            "❌ REQUEST NOT APPROVED",
            "━━━━━━━━━━━━━━━━━━━━",
            "An administrator has not approved your account request.",
            "Contact an administrator if you need more information.",
          ].join("\n");
    case "blocked":
      return language === "id"
        ? [
            "🚫 AKUN TIDAK AKTIF",
            "━━━━━━━━━━━━━━━━━━━━",
            "Akses bot untuk akun ini telah dinonaktifkan.",
          ].join("\n")
        : [
            "🚫 ACCOUNT DISABLED",
            "━━━━━━━━━━━━━━━━━━━━",
            "Bot access for this account has been disabled.",
          ].join("\n");
    case "verified":
      return language === "id" ? "✅ Akun Anda aktif." : "✅ Your account is active.";
    default:
      return language === "id" ? t(language, "start") : t(language, "start");
  }
}
