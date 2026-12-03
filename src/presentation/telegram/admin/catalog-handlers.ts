import type { Bot } from "grammy";
import type { UserService } from "../../../application/user-service.js";
import { registerPermissionHandlers } from "./permission-handlers.js";
import { registerRoleAssignmentHandlers } from "./role-assignment-handlers.js";
import { registerRoleHandlers } from "./role-handlers.js";
import { registerRolePermissionHandlers } from "./role-permission-handlers.js";

export function registerCatalogHandlers(bot: Bot, users: UserService): void {
  registerRoleHandlers(bot, users);
  registerPermissionHandlers(bot, users);
  registerRoleAssignmentHandlers(bot, users);
  registerRolePermissionHandlers(bot, users);
}
