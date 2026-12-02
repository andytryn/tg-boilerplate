import assert from "node:assert/strict";
import test from "node:test";
import {
  formatAccountDate,
  formatAlignedAccountRows,
  formatPermissionEntries,
} from "./admin-menu.js";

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

test("formats permission entries as readable preformatted blocks", () => {
  assert.equal(
    formatPermissionEntries([
      {
        permission: "roles:manage",
        description: "Kelola peran moderator",
        roles: "Dimiliki oleh: 👑 Admin Utama",
      },
      {
        permission: "users:block",
        description: "Blokir akun pengguna",
        roles: "Dimiliki oleh: 👑 Admin Utama",
      },
    ]),
    [
      "🔑 roles:manage",
      "   Kelola peran moderator",
      "   👥 Dimiliki oleh: 👑 Admin Utama",
      "",
      "🔑 users:block",
      "   Blokir akun pengguna",
      "   👥 Dimiliki oleh: 👑 Admin Utama",
    ].join("\n"),
  );
});

test("escapes HTML in permission entries", () => {
  assert.equal(
    formatPermissionEntries([
      { permission: "test<permission", description: "A & B", roles: "<admin>" },
    ]),
    "🔑 test&lt;permission\n   A &amp; B\n   👥 &lt;admin&gt;",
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
