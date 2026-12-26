import type { Logger } from '@/lib/logger';
import { HEARTBEAT_SECONDS, claim, complete, fail, heartbeat } from './queue';

/**
 * A handler receives the job's payload and must validate it (Zod) before use.
 * `job.signal` aborts when the handler has run past its time limit or the worker no
 * longer holds the job; a handler doing long work should stop when it does.
 */
export type JobHandler = (
  payload: Record<string, unknown>,
  job: { id: number; attempt: number; signal: AbortSignal },
) => Promise<void>;

export interface JobDefinition {
  handler: JobHandler;
  /** How long one attempt may take before it is given up on. */
  timeoutMs?: number;
}
export type JobHandlers = Record<string, JobHandler | JobDefinition>;

/** One attempt of any job may take this long unless its kind says otherwise. */
export const DEFAULT_JOB_TIMEOUT_MS = 10 * 60 * 1000;

const registry: Record<string, JobDefinition> = {};

/** Register the handler for a job kind. Call from a module's `jobs.ts`. */
export function registerJobHandler(
  kind: string,
  handler: JobHandler,
  options: { timeoutMs?: number } = {},
): void {
  if (registry[kind]) throw new Error(`A handler for job kind "${kind}" is already registered.`);
  registry[kind] = { handler, timeoutMs: options.timeoutMs };
}

export function registeredHandlers(): Record<string, JobDefinition> {
  return registry;
}

export interface RunOnceOptions {
  workerId: string;
  handlers: JobHandlers;
  logger: Logger;
  now?: Date;
  /** Time limit for kinds that do not set their own. */
  defaultTimeoutMs?: number;
  heartbeatMs?: number;
}

class JobTimeoutError extends Error {
  constructor(ms: number) {
    super(`The job ran past its time limit of ${Math.round(ms / 1000)} seconds.`);
    this.name = 'JobTimeoutError';
  }
}
class JobLockLostError extends Error {}

/**
 * Claim and run at most one job.
 *
 * While the handler runs, the lock is refreshed so no other worker takes the job.
 * A handler that runs past its time limit is given up on: the job is failed (and
 * retried later) and this returns, so one stuck handler cannot stop the worker.
 * 'lost' means another worker took the job over; nothing is recorded for it here.
 */
export async function runOnce(
  options: RunOnceOptions,
): Promise<'idle' | 'done' | 'failed' | 'lost'> {
  const { workerId, handlers, logger, now } = options;
  const job = await claim(workerId, { kinds: Object.keys(handlers), now });
  if (!job) return 'idle';
  const entry = handlers[job.kind] as JobHandler | JobDefinition;
  const definition: JobDefinition = typeof entry === 'function' ? { handler: entry } : entry;
  const timeoutMs = definition.timeoutMs ?? options.defaultTimeoutMs ?? DEFAULT_JOB_TIMEOUT_MS;
  const fields = { jobId: job.id, kind: job.kind, attempt: job.attemptCount };
  const started = Date.now();

  const controller = new AbortController();
  let stop: (reason: Error) => void = () => undefined;
  const stopped = new Promise<never>((_resolve, reject) => {
    stop = (reason) => {
      controller.abort(reason);
      reject(reason);
    };
  });
  const timer = setTimeout(() => stop(new JobTimeoutError(timeoutMs)), timeoutMs);
  const beat = setInterval(
    () => {
      heartbeat(job.id, workerId).then(
        (held) => {
          if (!held) stop(new JobLockLostError('Another worker holds this job.'));
        },
        // A missed beat is not fatal: the lock outlives several of them.
        (error: unknown) => logger.warn('job.heartbeat_failed', { ...fields, err: error }),
      );
    },
    options.heartbeatMs ?? HEARTBEAT_SECONDS * 1000,
  );

  try {
    const work = definition.handler(job.payload, {
      id: job.id,
      attempt: job.attemptCount,
      signal: controller.signal,
    });
    // If we stop waiting, the handler may still settle later; that must not crash the process.
    work.catch(() => undefined);
    await Promise.race([work, stopped]);
    if (!(await complete(job.id, workerId, { now }))) {
      logger.warn('job.lock_lost', { ...fields, at: 'complete' });
      return 'lost';
    }
    logger.info('job.done', { ...fields, ms: Date.now() - started });
    return 'done';
  } catch (error) {
    if (error instanceof JobLockLostError) {
      logger.warn('job.lock_lost', { ...fields, at: 'heartbeat' });
      return 'lost';
    }
    const status = await fail(job.id, workerId, error, { now });
    if (status === 'lost') {
      logger.warn('job.lock_lost', { ...fields, at: 'fail' });
      return 'lost';
    }
    logger.warn('job.failed', {
      ...fields,
      next: status,
      timedOut: error instanceof JobTimeoutError,
      err: error,
    });
    return 'failed';
  } finally {
    clearTimeout(timer);
    clearInterval(beat);
    stopped.catch(() => undefined);
  }
}

export interface WorkerLoopOptions {
  workerId: string;
  handlers: JobHandlers;
  logger: Logger;
  pollMs?: number;
  signal: AbortSignal;
  defaultTimeoutMs?: number;
  heartbeatMs?: number;
}

/** Wait `ms`, or until the signal aborts. Leaves no listener behind. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

/** Run jobs until the signal aborts. Sleeps `pollMs` when the queue is empty. */
export async function runWorker(options: WorkerLoopOptions): Promise<void> {
  const { pollMs = 1000, signal, logger } = options;
  logger.info('worker.started', { kinds: Object.keys(options.handlers) });
  while (!signal.aborted) {
    let outcome: Awaited<ReturnType<typeof runOnce>> | 'error';
    try {
      outcome = await runOnce(options);
    } catch (error) {
      logger.error('worker.error', { err: error });
      outcome = 'error';
    }
    if (outcome === 'idle') await sleep(pollMs, signal);
    if (outcome === 'error') await sleep(pollMs * 5, signal);
  }
  logger.info('worker.stopped');
}
