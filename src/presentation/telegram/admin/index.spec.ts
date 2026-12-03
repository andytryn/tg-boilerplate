import assert from "node:assert/strict";
import test from "node:test";
import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { registerAdminMenu } from "./index.js";

test("registers admin handlers for every feature without duplicate callback routes", () => {
  const callbackRoutes: string[] = [];
  const messageHandlers: string[] = [];
  const bot = {
    callbackQuery: (route: string | RegExp) => {
      callbackRoutes.push(typeof route === "string" ? route : route.toString());
    },
    on: (update: string) => {
      messageHandlers.push(update);
    },
  } as unknown as Bot;

  registerAdminMenu(
    bot,
    {} as UserService,
    async () => {},
    async () => {},
  );

  assert.equal(new Set(callbackRoutes).size, callbackRoutes.length);
  for (const route of [
    "admin:home",
    "admin:users",
    "admin:roles",
    "admin:permissions",
    "admin:bot",
    "admin:restart",
    "admin:restart:confirm",
    "admin:shutdown",
    "admin:shutdown:confirm",
    "/^admin:list:(verified|rejected|blocked):(\\d+)$/",
    "/^admin:userroles:(\\d+):(\\d+)$/",
    "/^admin:roleperm:(\\d+):(\\d+)$/",
    "/^admin:action:(verify|reject|unverify|block|unblock|delete_request):(\\d+):(pending|verified|rejected|blocked):(\\d+)$/",
  ]) {
    assert.ok(callbackRoutes.includes(route), `Missing admin callback route: ${route}`);
  }
  assert.deepEqual(messageHandlers, ["message:text"]);
});
