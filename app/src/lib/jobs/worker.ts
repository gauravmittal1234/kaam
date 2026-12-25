import type { Logger } from '@/lib/logger';
import { claim, complete, fail } from './queue';

/** A handler receives the job's payload and must validate it (Zod) before use. */
export type JobHandler = (
  payload: Record<string, unknown>,
  job: { id: number; attempt: number },
) => Promise<void>;
export type JobHandlers = Record<string, JobHandler>;

const registry: JobHandlers = {};

/** Register the handler for a job kind. Call from a module's `jobs.ts`. */
export function registerJobHandler(kind: string, handler: JobHandler): void {
  if (registry[kind]) throw new Error(`A handler for job kind "${kind}" is already registered.`);
  registry[kind] = handler;
}

export function registeredHandlers(): JobHandlers {
  return registry;
}

export interface RunOnceOptions {
  workerId: string;
  handlers: JobHandlers;
  logger: Logger;
  now?: Date;
}

/** Claim and run at most one job. */
export async function runOnce(options: RunOnceOptions): Promise<'idle' | 'done' | 'failed'> {
  const { workerId, handlers, logger, now } = options;
  const job = await claim(workerId, { kinds: Object.keys(handlers), now });
  if (!job) return 'idle';
  const handler = handlers[job.kind] as JobHandler;
  const fields = { jobId: job.id, kind: job.kind, attempt: job.attemptCount };
  const started = Date.now();
  try {
    await handler(job.payload, { id: job.id, attempt: job.attemptCount });
    await complete(job.id, { now });
    logger.info('job.done', { ...fields, ms: Date.now() - started });
    return 'done';
  } catch (error) {
    const status = await fail(job.id, error, { now });
    logger.warn('job.failed', { ...fields, next: status, err: error });
    return 'failed';
  }
}

export interface WorkerLoopOptions {
  workerId: string;
  handlers: JobHandlers;
  logger: Logger;
  pollMs?: number;
  signal: AbortSignal;
}

/** Run jobs until the signal aborts. Sleeps `pollMs` when the queue is empty. */
export async function runWorker(options: WorkerLoopOptions): Promise<void> {
  const { pollMs = 1000, signal, logger } = options;
  logger.info('worker.started', { kinds: Object.keys(options.handlers) });
  while (!signal.aborted) {
    let outcome: 'idle' | 'done' | 'failed' | 'error';
    try {
      outcome = await runOnce(options);
    } catch (error) {
      logger.error('worker.error', { err: error });
      outcome = 'error';
    }
    if (outcome === 'idle' || outcome === 'error') {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, outcome === 'error' ? pollMs * 5 : pollMs);
        signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
      });
    }
  }
  logger.info('worker.stopped');
}
