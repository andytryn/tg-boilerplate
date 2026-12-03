import assert from "node:assert/strict";
import test from "node:test";
import type { Context } from "grammy";
import type { UserService } from "../../application/user-service.js";
import { PERMISSIONS, type User } from "../../domain/user.js";
import { notifyUser, notifyVerificationReviewers } from "./notifications.js";

interface SentMessage {
  chatId: number;
  text: string;
  options?: { reply_markup?: { inline_keyboard: { callback_data?: string }[][] } };
}

function notificationContext(sent: SentMessage[]): Context {
  return {
    api: {
      sendMessage: async (chatId: number, text: string, options?: SentMessage["options"]) => {
        sent.push({ chatId, text, options });
      },
    },
  } as unknown as Context;
}

const pendingUser: User = {
  telegramId: 200,
  username: "new_user",
  firstName: "New",
  lastName: "User",
  status: "pending",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

test("notifies eligible reviewers with only the actions granted by their permissions", async () => {
  const sent: SentMessage[] = [];
  const users = {
    listVerificationReviewers: () => [101, 102],
    getLanguage: (telegramId: number) => (telegramId === 101 ? "en" : "id"),
    hasPermission: (telegramId: number, permission: string) =>
      telegramId === 101 && permission === PERMISSIONS.VERIFICATION_VERIFY,
  } as unknown as UserService;

  await notifyVerificationReviewers(notificationContext(sent), users, pendingUser);

  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.chatId, 101);
  assert.match(sent[0]?.text ?? "", /Verification request/i);
  assert.deepEqual(
    sent[0]?.options?.reply_markup?.inline_keyboard.flatMap((row) =>
      row.map((button) => button.callback_data),
    ),
    ["admin:action:verify:200:pending:0"],
  );
});

test("sends localized account notifications including dynamic role names", async () => {
  const sent: SentMessage[] = [];

  await notifyUser(notificationContext(sent), 200, "role_grant", "en", "account_reviewer");

  assert.deepEqual(sent, [
    {
      chatId: 200,
      text: "✅ Role account_reviewer has been granted to your account.",
      options: undefined,
    },
  ]);
});
