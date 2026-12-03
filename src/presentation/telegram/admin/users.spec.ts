import assert from "node:assert/strict";
import test from "node:test";
import type { Context } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { UserService as ApplicationUserService } from "../../../application/user-service.js";
import Database from "better-sqlite3";
import { resolve } from "node:path";
import { applyMigrations } from "../../../infrastructure/sqlite/migration-runner.js";
import { SqliteUserRepository } from "../../../infrastructure/sqlite/user-repository.js";
import { showUserRoles } from "./users.js";

interface ScreenResult {
  text: string;
  buttons: { text: string; callback_data?: string }[];
  rows: string[][];
}

function createContext(): { context: Context; result: ScreenResult } {
  const result: ScreenResult = { text: "", buttons: [], rows: [] };
  const context = {
    from: { id: 100 },
    chat: { type: "private" },
    answerCallbackQuery: async () => {},
    editMessageText: async (
      text: string,
      options?: {
        reply_markup?: {
          inline_keyboard: { text: string; callback_data?: string }[][];
        };
      },
    ) => {
      result.text = text;
      const rows = options?.reply_markup?.inline_keyboard ?? [];
      result.buttons = rows.flat();
      result.rows = rows.map((row) =>
        row.map((button) => ("callback_data" in button ? (button.callback_data ?? "") : "")),
      );
    },
  } as unknown as Context;
  return { context, result };
}

function createUsers(roles: { id: number; name: string }[]): UserService {
  return {
    canAssignUserRoles: () => true,
    getLanguage: () => "id",
    findByTelegramId: () => ({
      telegramId: 200,
      username: null,
      firstName: "Johnny",
      lastName: null,
      status: "verified",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }),
    listAssignedRoles: () => [4],
    listRoles: () => roles.map(({ id, name }) => ({ id, name, description: "", permissions: [] })),
  } as unknown as UserService;
}

test("shows assignable custom roles and current assignment state", async () => {
  const { context, result } = createContext();
  await showUserRoles(
    context,
    createUsers([
      { id: 1, name: "super_admin" },
      { id: 2, name: "users" },
      { id: 3, name: "support_agent" },
      { id: 4, name: "content_editor" },
    ]),
    200,
    0,
  );

  assert.equal(result.text, "🎭 Atur Peran\n\nPilih peran untuk Johnny.");
  assert.deepEqual(
    result.buttons.map(({ text, callback_data }) => ({ text, callback_data })),
    [
      { text: "➕ support_agent", callback_data: "admin:userrole:3:200:0" },
      { text: "✅ content_editor", callback_data: "admin:userrole:4:200:0" },
      { text: "⬅️ Kembali", callback_data: "admin:user:200:verified:0" },
      { text: "🏠 Menu Utama", callback_data: "menu:home" },
    ],
  );
  assert.deepEqual(result.rows.at(-1), ["admin:user:200:verified:0", "menu:home"]);
});

test("explains when no assignable custom roles exist without leaving the assignment screen", async () => {
  const { context, result } = createContext();
  await showUserRoles(
    context,
    createUsers([
      { id: 1, name: "super_admin" },
      { id: 2, name: "users" },
    ]),
    200,
    0,
  );

  assert.equal(
    result.text,
    "🎭 Atur Peran\n\nPilih peran untuk Johnny.\n\nBelum ada peran kustom yang dapat diberikan kepada pengguna ini.",
  );
  assert.deepEqual(
    result.buttons.map(({ text, callback_data }) => ({ text, callback_data })),
    [
      { text: "⬅️ Kembali", callback_data: "admin:user:200:verified:0" },
      { text: "🏠 Menu Utama", callback_data: "menu:home" },
    ],
  );
  assert.deepEqual(result.rows, [["admin:user:200:verified:0", "menu:home"]]);
});

test("lists and assigns a custom moderator role through the real application and SQLite adapters", async () => {
  const database = new Database(":memory:");
  database.pragma("foreign_keys = ON");
  applyMigrations(database, resolve("db/migrations"));
  const users = new ApplicationUserService(new SqliteUserRepository(database), 100);
  users.register({ telegramId: 100, username: null, firstName: "Admin", lastName: null });
  users.register({ telegramId: 200, username: null, firstName: "Johnny", lastName: null });
  users.moderate(100, 200, "verify");
  const moderator = users.createRole(100, "moderator", "Moderate account activity");
  const { context, result } = createContext();

  await showUserRoles(context, users, 200, 0);
  const moderatorButton = result.buttons.find(
    ({ callback_data }) => callback_data === `admin:userrole:${moderator.id}:200:0`,
  );
  assert.equal(moderatorButton?.text, "➕ moderator");

  users.assignRole(100, 200, moderator.id);
  await showUserRoles(context, users, 200, 0);
  assert.equal(
    result.buttons.find(
      ({ callback_data }) => callback_data === `admin:userrole:${moderator.id}:200:0`,
    )?.text,
    "✅ moderator",
  );
  assert.deepEqual(users.listAssignedRoles(100, 200), [moderator.id]);
  database.close();
});
