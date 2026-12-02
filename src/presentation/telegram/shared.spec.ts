import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml, formatAlignedAccountRows } from "./shared.js";
import { t } from "./i18n.js";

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

test("escapes user-provided verification details for Telegram HTML", () => {
  assert.equal(escapeHtml("<Johnny & Howard>"), "&lt;Johnny &amp; Howard&gt;");
});
