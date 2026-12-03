import { GrammyError, HttpError } from "grammy";

export function safeTelegramErrorDetails(error: unknown): { errorName: string } {
  if (error instanceof GrammyError) return { errorName: "GrammyError" };
  if (error instanceof HttpError) return { errorName: "HttpError" };
  if (error instanceof Error && Object.getPrototypeOf(error) === Error.prototype) {
    return { errorName: "Error" };
  }
  return { errorName: "UnknownError" };
}
