import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { cancelPendingAdminInput } from "../admin/index.js";
import { registerSettingsAdminHandler } from "./admin-handler.js";
import { registerSettingsCallbackHandlers } from "./callback-handlers.js";
import { cancelPendingTimeZoneInput, registerTimeZoneInputHandlers } from "./timezone-input.js";

export function cancelPendingInput(telegramId: number): boolean {
  return cancelPendingTimeZoneInput(telegramId) || cancelPendingAdminInput(telegramId);
}

export function registerSettingsMenu(bot: Bot, users: UserService): void {
  registerSettingsCallbackHandlers(bot, users);
  registerSettingsAdminHandler(bot, users);
  registerTimeZoneInputHandlers(bot, users);
}
