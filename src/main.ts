import { env } from "./config/env.js";
import { logger } from "./infrastructure/logging/logger.js";
import { database, userRepository } from "./infrastructure/sqlite/database.js";
import { Scheduler } from "./infrastructure/scheduler/scheduler.js";
import { createTelegramBot } from "./presentation/telegram/bot.js";
import { safeTelegramErrorDetails } from "./presentation/telegram/telegram-error.js";
import { UserService } from "./application/user-service.js";

const userService = new UserService(userRepository, env.superAdminTelegramId);
const scheduler = new Scheduler(logger);
let stopping = false;
let restarting = false;
let pollingPromise: Promise<void> | null = null;

function startPolling(): void {
  pollingPromise = bot.start({
    onStart: (botInfo) => logger.info(`Bot @${botInfo.username} is running.`),
  });
  void pollingPromise.catch((error: unknown) => {
    if (!stopping && !restarting) {
      logger.error("Telegram long polling stopped unexpectedly", safeTelegramErrorDetails(error));
    }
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
  await Promise.all([pollingPromise?.catch(() => undefined), scheduler.stop()]);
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
    { command: "cancel", description: "Cancel the current input operation" },
  ] as const;
  const localizedCommands = {
    id: [
      { command: "start", description: "Daftar atau buka menu utama" },
      { command: "cancel", description: "Batalkan input yang sedang berlangsung" },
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
    logger.warn(
      "Could not register Telegram command menus; bot polling will continue",
      safeTelegramErrorDetails(error),
    );
  }
}

await registerBotCommands();
scheduler.start();
startPolling();
