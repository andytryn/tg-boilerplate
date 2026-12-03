import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GrammyError, HttpError } from "grammy";
import { safeTelegramErrorDetails } from "./telegram-error.js";

describe("safeTelegramErrorDetails", () => {
  it("does not expose Telegram error messages or request payloads", () => {
    const error = new GrammyError(
      "Call failed with private message body",
      { ok: false, error_code: 400, description: "Bad Request" },
      "sendMessage",
      { chat_id: 123, text: "private message body" },
    );
    const details = safeTelegramErrorDetails(error);

    assert.deepEqual(details, { errorName: "GrammyError" });
    assert.equal(JSON.stringify(details).includes("private message body"), false);
    assert.equal(JSON.stringify(details).includes("123"), false);
  });

  it("does not expose the wrapped network error or handle non-Error values", () => {
    const error = new HttpError("Network failed with private message body", new Error("secret"));

    assert.deepEqual(safeTelegramErrorDetails(error), { errorName: "HttpError" });
    assert.deepEqual(safeTelegramErrorDetails("private message body"), {
      errorName: "UnknownError",
    });
  });
});
