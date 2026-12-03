import assert from "node:assert/strict";
import test from "node:test";
import {
  adminHomeKeyboard,
  formatAccountDate,
  formatAccountDetailText,
  formatAlignedAccountRows,
  formatPermissionEntries,
  isAssignableRoleName,
  parseCatalogInput,
  permissionTranslationKey,
  userRoleAssignmentKeyboard,
} from "./admin-menu.js";

test("shows only independently authorized Admin Panel sections", () => {
  const keyboard = adminHomeKeyboard("en", {
    users: true,
    roles: false,
    permissions: false,
    bot: true,
  });
  const buttons = keyboard.inline_keyboard
    .flat()
    .map((button) => ("callback_data" in button ? button.callback_data : undefined));
  assert.deepEqual(buttons, ["admin:users", "admin:bot", "settings:open", "menu:home"]);
  assert.deepEqual(
    keyboard.inline_keyboard
      .at(-1)
      ?.map((button) => ("callback_data" in button ? button.callback_data : undefined)),
    ["settings:open", "menu:home"],
  );
});

test("shows a dedicated role assignment submenu with current selections and a back action", () => {
  const keyboard = userRoleAssignmentKeyboard(
    "id",
    294799661,
    2,
    [
      { id: 3, name: "support_agent" },
      { id: 4, name: "content_editor" },
    ],
    [4],
  );
  assert.deepEqual(
    keyboard.inline_keyboard
      .flat()
      .map((button) => ("callback_data" in button ? button : undefined)),
    [
      { text: "➕ support_agent", callback_data: "admin:userrole:3:294799661:2" },
      { text: "✅ content_editor", callback_data: "admin:userrole:4:294799661:2" },
      { text: "⬅️ Kembali", callback_data: "admin:user:294799661:verified:2" },
      { text: "🏠 Menu Utama", callback_data: "menu:home" },
    ],
  );
  assert.deepEqual(
    keyboard.inline_keyboard
      .at(-1)
      ?.map((button) => ("callback_data" in button ? button.callback_data : undefined)),
    ["admin:user:294799661:verified:2", "menu:home"],
  );
});

test("keeps built-in roles out of manual role assignment", () => {
  assert.equal(isAssignableRoleName("super_admin"), false);
  assert.equal(isAssignableRoleName("users"), false);
  assert.equal(isAssignableRoleName("support_agent"), true);
});

test("maps built-in permission labels and falls back for dynamic permissions", () => {
  assert.equal(permissionTranslationKey("verification:read"), "permissionRead");
  assert.equal(permissionTranslationKey("users:block"), "permissionBlock");
  assert.equal(permissionTranslationKey("content:publish"), "permissionRoles");
});

test("parses catalog input with a trimmed name and multiline description", () => {
  assert.deepEqual(parseCatalogInput("  content:edit  \n Edit articles \nand drafts "), {
    name: "content:edit",
    description: "Edit articles\nand drafts",
  });
  assert.equal(parseCatalogInput("missing-description"), null);
  assert.equal(parseCatalogInput("\n  \n"), null);
});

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

test("formats account detail heading with a blank line before the preformatted block", () => {
  assert.equal(
    formatAccountDetailText("👤 DETAIL AKUN", "details"),
    "👤 DETAIL AKUN\n\n<pre>details</pre>",
  );
});

test("formats permission entries as readable preformatted blocks", () => {
  assert.deepEqual(
    formatPermissionEntries([
      {
        permission: "roles:manage",
        description: "Kelola peran",
        roles: "Dimiliki oleh: 👑 Admin Utama",
      },
      {
        permission: "users:block",
        description: "Blokir akun pengguna",
        roles: "Dimiliki oleh: 👑 Admin Utama",
      },
    ]),
    [
      "🔑 roles:manage\n   Kelola peran\n   👥 Dimiliki oleh: 👑 Admin Utama",
      "🔑 users:block\n   Blokir akun pengguna\n   👥 Dimiliki oleh: 👑 Admin Utama",
    ],
  );
});

test("escapes HTML in permission entries", () => {
  assert.deepEqual(
    formatPermissionEntries([
      { permission: "test<permission", description: "A & B", roles: "<admin>" },
    ]),
    ["🔑 test&lt;permission\n   A &amp; B\n   👥 &lt;admin&gt;"],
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
