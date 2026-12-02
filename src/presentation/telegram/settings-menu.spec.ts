import assert from "node:assert/strict";
import test from "node:test";
import { settingsMenuCallbacks } from "./settings-menu.js";

test("shows only independently authorized Settings menu entries", () => {
  assert.deepEqual(
    settingsMenuCallbacks({ settings: true, timezone: false, language: true, admin: false }),
    ["settings:language", "menu:home"],
  );
  assert.deepEqual(
    settingsMenuCallbacks({ settings: false, timezone: true, language: true, admin: true }),
    [],
  );
  assert.deepEqual(
    settingsMenuCallbacks({ settings: true, timezone: true, language: true, admin: true }),
    ["settings:timezone", "settings:language", "settings:admin", "menu:home"],
  );
});
