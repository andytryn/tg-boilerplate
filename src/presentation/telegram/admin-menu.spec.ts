import assert from "node:assert/strict";
import test from "node:test";
import { formatAccountDate, formatAlignedAccountRows } from "./admin-menu.js";

test("formats account detail rows with aligned labels and spacing only", () => {
  assert.equal(
    formatAlignedAccountRows([
      ["🆔 ID", "294799661"],
      ["👤 Nama", "PelajarF"],
      ["🔗 Nama akun", "@NodeShell"],
      ["📌 Status", "✅ Aktif"],
      ["🗓️ Terdaftar", "2 Desember 2026 - 09:54:55 WIB"],
    ]),
    [
      "🆔 ID           294799661",
      "👤 Nama         PelajarF",
      "🔗 Nama akun    @NodeShell",
      "📌 Status       ✅ Aktif",
      "🗓️ Terdaftar    2 Desember 2026 - 09:54:55 WIB",
    ].join("\n"),
  );
});

test("formats account creation timestamps with Indonesian month, seconds, and WIB", () => {
  assert.equal(
    formatAccountDate("2026-12-02T02:54:50.000Z", "Asia/Jakarta"),
    "2 Desember 2026 - 09:54:50 WIB",
  );
});

test("formats account creation timestamps in the selected time zone", () => {
  assert.equal(
    formatAccountDate("2026-12-02T02:54:50.000Z", "UTC"),
    "2 Desember 2026 - 02:54:50 UTC",
  );
});
