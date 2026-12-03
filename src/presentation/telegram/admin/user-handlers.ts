import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import type { ModerationAction, UserStatus } from "../../../domain/user.js";
import { t } from "../i18n.js";
import { notifyUser } from "../shared.js";
import { languageFor } from "./shared.js";
import { showPending, showUserDetail, showUserList } from "./users.js";

export function registerUserHandlers(bot: Bot, users: UserService): void {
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
}
