export type LogLevel = "trace" | "debug" | "info" | "warn" | "error" | "fatal";

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60,
};

const LEVEL_COLOR: Record<LogLevel, string> = {
  trace: "\u001b[90m",
  debug: "\u001b[36m",
  info: "\u001b[32m",
  warn: "\u001b[33m",
  error: "\u001b[31m",
  fatal: "\u001b[1;31m",
};

const RESET = "\u001b[0m";
const configuredLevel = process.env.LOG_LEVEL?.toLowerCase() ?? "info";
const minimumLevel: LogLevel = Object.hasOwn(LEVEL_WEIGHT, configuredLevel)
  ? (configuredLevel as LogLevel)
  : "info";

function serializeError(value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  return value;
}

function write(level: LogLevel, message: string, details?: unknown): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[minimumLevel]) return;

  const timestamp = new Date().toISOString().slice(11, 23);
  const color = process.stdout.isTTY ? LEVEL_COLOR[level] : "";
  const reset = process.stdout.isTTY ? RESET : "";
  const prefix = `${color}${level.toUpperCase().padEnd(5)}${reset} [${timestamp}] (${process.pid}):`;
  const extra = details === undefined ? "" : ` ${JSON.stringify(serializeError(details))}`;
  const line = `${prefix} ${message}${extra}\n`;
  const stream = level === "error" || level === "fatal" ? process.stderr : process.stdout;
  stream.write(line);
}

export const logger = {
  trace: (message: string, details?: unknown) => write("trace", message, details),
  debug: (message: string, details?: unknown) => write("debug", message, details),
  info: (message: string, details?: unknown) => write("info", message, details),
  warn: (message: string, details?: unknown) => write("warn", message, details),
  error: (message: string, details?: unknown) => write("error", message, details),
  fatal: (message: string, details?: unknown) => write("fatal", message, details),
};
