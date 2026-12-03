import assert from "node:assert/strict";
import test from "node:test";
import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { registerSettingsMenu } from "./index.js";

test("registers settings callbacks and input handlers exactly once", () => {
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

  registerSettingsMenu(bot, {} as UserService);

  assert.equal(new Set(callbackRoutes).size, callbackRoutes.length);
  for (const route of [
    "settings:open",
    "settings:admin",
    "settings:timezone",
    "settings:timezone:custom",
    "settings:language",
    "/^language:set:(id|en)$/",
    "/^timezone:set:(.+)$/",
  ]) {
    assert.ok(callbackRoutes.includes(route), `Missing settings callback route: ${route}`);
  }
  assert.deepEqual(messageHandlers, ["message:text"]);
});
