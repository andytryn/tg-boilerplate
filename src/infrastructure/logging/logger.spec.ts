import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

const loggerPath = pathToFileURL(`${process.cwd()}/src/infrastructure/logging/logger.ts`).href;

describe("CLI logger", () => {
  it("matches the reference level badge, timestamp, and process id format", () => {
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        `import { logger } from ${JSON.stringify(loggerPath)}; logger.info("logger smoke");`,
      ],
      { encoding: "utf8", env: { ...process.env, LOG_LEVEL: "info" } },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /^INFO {2}\[\d{2}:\d{2}:\d{2}\.\d{3}\] \(\d+\): logger smoke\r?\n$/,
    );
  });

  it("supports the reference trace and fatal levels with threshold filtering", () => {
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        `import { logger } from ${JSON.stringify(loggerPath)}; logger.trace("hidden"); logger.fatal("fatal visible");`,
      ],
      { encoding: "utf8", env: { ...process.env, LOG_LEVEL: "fatal" } },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^FATAL \[\d{2}:\d{2}:\d{2}\.\d{3}\] \(\d+\): fatal visible\r?\n$/);
  });
});
