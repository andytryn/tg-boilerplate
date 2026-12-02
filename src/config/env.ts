import "dotenv/config";

function requiredString(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function positiveInteger(name: string): number {
  const value = Number(requiredString(name));
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive safe integer.`);
  }
  return value;
}

export const env = {
  botToken: requiredString("BOT_TOKEN"),
  databasePath: process.env.DATABASE_PATH?.trim() || "./data/bot.sqlite",
  superAdminTelegramId: positiveInteger("TELEGRAM_SUPERADMIN_ID"),
};
