import { logger as defaultLogger } from "../logging/logger.js";

type SchedulerLogger = Pick<typeof defaultLogger, "error" | "info">;

export interface ScheduledJob {
  name: string;
  intervalMs: number;
  run: (signal: AbortSignal) => void | Promise<void>;
}

interface RegisteredJob extends ScheduledJob {
  timer?: ReturnType<typeof setTimeout>;
  running?: Promise<void>;
}

const MAX_TIMEOUT_MS = 2_147_483_647;

export class Scheduler {
  private readonly jobs = new Map<string, RegisteredJob>();
  private readonly abortController = new AbortController();
  private started = false;
  private stopped = false;
  private stopPromise?: Promise<void>;

  constructor(private readonly logger: SchedulerLogger = defaultLogger) {}

  register(job: ScheduledJob): void {
    if (this.stopped) throw new Error("Cannot register a job after the scheduler has stopped.");
    if (!job.name.trim()) throw new Error("Scheduled jobs must have a name.");
    if (
      !Number.isSafeInteger(job.intervalMs) ||
      job.intervalMs < 1 ||
      job.intervalMs > MAX_TIMEOUT_MS
    ) {
      throw new Error(`Invalid interval for scheduled job "${job.name}".`);
    }
    if (this.jobs.has(job.name))
      throw new Error(`Scheduled job "${job.name}" is already registered.`);

    const registeredJob: RegisteredJob = { ...job };
    this.jobs.set(job.name, registeredJob);
    if (this.started) this.schedule(registeredJob);
  }

  start(): void {
    if (this.stopped) throw new Error("Cannot start a scheduler that has stopped.");
    if (this.started) return;

    this.started = true;
    for (const job of this.jobs.values()) this.schedule(job);
    if (this.jobs.size > 0) this.logger.info(`Scheduler started with ${this.jobs.size} job(s).`);
  }

  stop(): Promise<void> {
    if (this.stopPromise) return this.stopPromise;

    this.started = false;
    this.stopped = true;
    this.abortController.abort();
    for (const job of this.jobs.values()) {
      if (job.timer) clearTimeout(job.timer);
      job.timer = undefined;
    }

    this.stopPromise = Promise.all(
      [...this.jobs.values()].flatMap((job) => (job.running ? [job.running] : [])),
    ).then(() => {
      if (this.jobs.size > 0) this.logger.info("Scheduler stopped.");
    });
    return this.stopPromise;
  }

  private schedule(job: RegisteredJob): void {
    if (!this.started || this.stopped || job.timer || job.running) return;

    job.timer = setTimeout(() => {
      job.timer = undefined;
      if (!this.started || this.stopped) return;

      job.running = Promise.resolve()
        .then(() => job.run(this.abortController.signal))
        .catch(() => {
          this.logger.error(`Scheduled job "${job.name}" failed.`);
        })
        .finally(() => {
          job.running = undefined;
          if (this.started && !this.stopped) this.schedule(job);
        });
    }, job.intervalMs);
  }
}
