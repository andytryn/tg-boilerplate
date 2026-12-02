import { env } from "./config/env.js";
import { logger } from "./infrastructure/logging/logger.js";
import { database, userRepository } from "./infrastructure/sqlite/database.js";
import { createTelegramBot } from "./presentation/telegram/bot.js";
import { UserService } from "./application/user-service.js";

const userService = new UserService(userRepository, env.superAdminTelegramId);
let stopping = false;
let restarting = false;
let pollingPromise: Promise<void> | null = null;

function startPolling(): void {
  pollingPromise = bot.start({
    onStart: (botInfo) => logger.info(`Bot @${botInfo.username} is running.`),
  });
  void pollingPromise.catch((error: unknown) => {
    if (!stopping && !restarting) logger.error("Telegram long polling stopped unexpectedly", error);
  });
}

async function restartBot(): Promise<void> {
  if (stopping || restarting) return;
  restarting = true;
  logger.warn("Bot restart requested by super administrator.");
  bot.stop();
  await pollingPromise?.catch(() => undefined);
  if (stopping) return;
  await new Promise((resolve) => setTimeout(resolve, 500));
  restarting = false;
  startPolling();
}

async function shutdown(reason: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info(`Shutting down bot (${reason}).`);
  bot.stop();
  await pollingPromise?.catch(() => undefined);
  database.close();
  logger.info("Bot stopped and database closed.");
}

const bot = createTelegramBot(env.botToken, userService, restartBot, () =>
  shutdown("admin request"),
);

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

async function registerBotCommands(): Promise<void> {
  const commands = [
    { command: "start", description: "Register or open the main menu" },
    { command: "help", description: "Show available commands" },
    { command: "settings", description: "Open account settings" },
    { command: "admin", description: "Open the Admin Panel" },
    { command: "pending", description: "List pending verification requests" },
    { command: "verify", description: "Approve a user account" },
    { command: "reject", description: "Reject a verification request" },
    { command: "unverify", description: "Revoke account verification" },
    { command: "block", description: "Block a user account" },
    { command: "unblock", description: "Unblock an account (returns to pending)" },
    { command: "grantmod", description: "Grant the moderator role" },
    { command: "revokemod", description: "Revoke the moderator role" },
  ] as const;
  const localizedCommands = {
    id: [
      { command: "start", description: "Daftar atau buka menu utama" },
      { command: "help", description: "Tampilkan perintah yang tersedia" },
      { command: "settings", description: "Buka pengaturan akun" },
      { command: "admin", description: "Buka Admin Panel" },
      { command: "pending", description: "Lihat permintaan verifikasi" },
      { command: "verify", description: "Setujui akun pengguna" },
      { command: "reject", description: "Tolak permintaan verifikasi" },
      { command: "unverify", description: "Cabut verifikasi akun" },
      { command: "block", description: "Blokir akun pengguna" },
      { command: "unblock", description: "Buka blokir akun" },
      { command: "grantmod", description: "Berikan role moderator" },
      { command: "revokemod", description: "Cabut role moderator" },
    ],
    en: commands,
  };
  try {
    await bot.api.setMyCommands(commands, {
      scope: { type: "all_private_chats" },
    });
    for (const language of ["id", "en"] as const) {
      await bot.api.setMyCommands(localizedCommands[language], {
        scope: { type: "all_private_chats" },
        language_code: language,
      });
    }
    await bot.api.deleteMyCommands({ scope: { type: "all_group_chats" } });
    logger.info("Indonesian and English Telegram command menus registered.");
  } catch (error) {
    logger.warn("Could not register Telegram command menus; bot polling will continue", error);
  }
}

await registerBotCommands();
startPolling();
