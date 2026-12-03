import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml, formatAlignedAccountRows, roleNotificationMessage } from "./shared.js";
import { mainMenuKeyboard } from "./bot.js";
import { t } from "./i18n.js";

test("shows only the Settings button on the main dashboard", () => {
  assert.deepEqual(mainMenuKeyboard("en", false), undefined);
  assert.deepEqual(
    mainMenuKeyboard("en", true)
      ?.inline_keyboard.flat()
      .map((button) => ("callback_data" in button ? button.callback_data : undefined)),
    ["settings:open"],
  );
});

test("localizes the role assignment submenu in both languages", () => {
  assert.equal(
    t("id", "roleAssignmentTitle", { name: "PelajarF" }),
    "🎭 Atur Peran\n\nPilih peran untuk PelajarF.",
  );
  assert.equal(
    t("en", "roleAssignmentTitle", { name: "Learner" }),
    "🎭 Manage Roles\n\nChoose a role for Learner.",
  );
});

test("aligns verification request details with padding", () => {
  assert.equal(
    formatAlignedAccountRows([
      ["👤 Nama:", "Johnny Howard"],
      ["🔗 Nama akun:", "@johnny_howardss"],
      ["🆔 ID:", "8519686769"],
    ]),
    [
      "👤 Nama:       Johnny Howard",
      "🔗 Nama akun:  @johnny_howardss",
      "🆔 ID:         8519686769",
    ].join("\n"),
  );
});

test("communicates the default role, pending restrictions, and verified access in both locales", () => {
  assert.match(t("id", "statusPendingMessage"), /peran users.*fitur bot tersedia setelah admin/i);
  assert.match(
    t("en", "statusPendingMessage"),
    /users role assigned.*features.*after an administrator/i,
  );
  assert.match(t("id", "statusVerifiedMessage"), /kirim \/start kembali/i);
  assert.match(t("en", "statusVerifiedMessage"), /send \/start again/i);
});

test("formats the account approval notification as a friendly localized message", () => {
  assert.equal(
    t("id", "notificationVerify"),
    "🎉 Selamat, akunmu disetujui!\n\nAkunmu sekarang aktif dan siap digunakan.\n\nKirim /start untuk membuka menu utama.",
  );
  assert.equal(
    t("en", "notificationVerify"),
    "🎉 Congratulations, your account has been approved!\n\nYour account is now active and ready to use.\n\nSend /start to open the main menu.",
  );
});

test("formats localized notifications for dynamically named roles", () => {
  assert.equal(
    roleNotificationMessage("role_grant", "account_approver", "en"),
    "✅ Role account_approver has been granted to your account.",
  );
  assert.equal(
    roleNotificationMessage("role_revoke", "content_editor", "id"),
    "ℹ️ Peran content_editor telah dicabut dari akun Anda.",
  );
});

test("escapes user-provided verification details for Telegram HTML", () => {
  assert.equal(escapeHtml("<Johnny & Howard>"), "&lt;Johnny &amp; Howard&gt;");
});
