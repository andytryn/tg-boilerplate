import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml, formatAlignedAccountRows } from "./shared.js";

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

test("escapes user-provided verification details for Telegram HTML", () => {
  assert.equal(escapeHtml("<Johnny & Howard>"), "&lt;Johnny &amp; Howard&gt;");
});
