import assert from "node:assert/strict";
import test from "node:test";
import { Scheduler } from "./scheduler.js";

const quietLogger = { error: () => undefined, info: () => undefined };

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitFor(predicate: () => boolean, timeoutMs = 1_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate() && Date.now() < deadline) await wait(5);
  assert.ok(predicate(), "condition was not met before timeout");
}

test("runs registered jobs at intervals without overlapping executions", async () => {
  const scheduler = new Scheduler(quietLogger);
  let activeRuns = 0;
  let maximumActiveRuns = 0;
  let runCount = 0;

  scheduler.register({
    name: "sample watcher",
    intervalMs: 5,
    run: async () => {
      activeRuns += 1;
      maximumActiveRuns = Math.max(maximumActiveRuns, activeRuns);
      runCount += 1;
      await wait(12);
      activeRuns -= 1;
    },
  });

  scheduler.start();
  await waitFor(() => runCount >= 2);
  await scheduler.stop();

  assert.ok(runCount >= 2);
  assert.equal(activeRuns, 0);
  assert.equal(maximumActiveRuns, 1);
});

test("allows registering jobs after start and stops future executions", async () => {
  const scheduler = new Scheduler(quietLogger);
  let runCount = 0;
  scheduler.start();
  scheduler.register({
    name: "late job",
    intervalMs: 5,
    run: () => {
      runCount += 1;
    },
  });

  await wait(15);
  await scheduler.stop();
  const stoppedRunCount = runCount;
  await wait(15);

  assert.ok(stoppedRunCount > 0);
  assert.equal(runCount, stoppedRunCount);
});

test("rejects invalid and duplicate job registrations", () => {
  const scheduler = new Scheduler(quietLogger);
  const job = { name: "unique", intervalMs: 10, run: () => undefined };

  scheduler.register(job);
  assert.throws(() => scheduler.register(job), /already registered/);
  assert.throws(() => scheduler.register({ ...job, intervalMs: 0 }), /Invalid interval/);
  assert.throws(() => scheduler.register({ ...job, name: "  " }), /must have a name/);
});

test("aborts active jobs on shutdown", async () => {
  const scheduler = new Scheduler(quietLogger);
  let receivedSignal: AbortSignal | undefined;
  scheduler.register({
    name: "abortable job",
    intervalMs: 1,
    run: (signal) => {
      receivedSignal = signal;
    },
  });

  scheduler.start();
  await wait(5);
  await scheduler.stop();

  assert.ok(receivedSignal);
  assert.equal(receivedSignal.aborted, true);
});

test("continues scheduling a job after an execution fails", async () => {
  let errorCount = 0;
  const scheduler = new Scheduler({
    error: () => {
      errorCount += 1;
    },
    info: () => undefined,
  });
  let runCount = 0;
  scheduler.register({
    name: "recovering job",
    intervalMs: 2,
    run: () => {
      runCount += 1;
      if (runCount === 1) throw new Error("expected test failure");
    },
  });

  scheduler.start();
  await waitFor(() => runCount >= 2);
  await scheduler.stop();

  assert.ok(runCount >= 2);
  assert.equal(errorCount, 1);
});

test("does not allow restarting after shutdown", async () => {
  const scheduler = new Scheduler(quietLogger);
  await scheduler.stop();
  assert.throws(() => scheduler.start(), /has stopped/);
});
