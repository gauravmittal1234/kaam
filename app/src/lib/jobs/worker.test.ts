import { getEventListeners } from 'node:events';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { createLogger } from '@/lib/logger';
import { resetDatabase } from '@/test/db';
import { enqueue, getJob } from './queue';
import { runOnce, runWorker, type JobHandlers } from './worker';

const logger = createLogger({ level: 'error', write: () => undefined });
const NOW = new Date('2026-12-25T10:00:00Z');
/** Due already by the real clock, for tests that let real time pass. */
const PAST = new Date(Date.now() - 60_000);

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

describe('runOnce', () => {
  it('reports idle when the queue is empty', async () => {
    expect(await runOnce({ workerId: 'w', handlers: {}, logger, now: NOW })).toBe('idle');
  });

  it('runs the handler for the job kind with its payload and marks it done', async () => {
    const seen: unknown[] = [];
    const handlers: JobHandlers = { greet: async (payload) => void seen.push(payload) };
    const id = await enqueue('greet', { name: 'Asha' }, { runAt: NOW });
    expect(await runOnce({ workerId: 'w', handlers, logger, now: NOW })).toBe('done');
    expect(seen).toEqual([{ name: 'Asha' }]);
    expect((await getJob(id))?.status).toBe('done');
  });

  it('re-queues the job when its handler throws', async () => {
    const handlers: JobHandlers = {
      flaky: async () => {
        throw new Error('nope');
      },
    };
    const id = await enqueue('flaky', {}, { runAt: NOW });
    expect(await runOnce({ workerId: 'w', handlers, logger, now: NOW })).toBe('failed');
    expect(await getJob(id)).toMatchObject({ status: 'queued', lastError: 'nope' });
  });

  it('does not claim kinds it has no handler for', async () => {
    const id = await enqueue('unknown.kind', {}, { runAt: NOW });
    expect(await runOnce({ workerId: 'w', handlers: {}, logger, now: NOW })).toBe('idle');
    expect((await getJob(id))?.status).toBe('queued');
  });

  it('gives up on a handler that runs past its time limit and moves on', async () => {
    let signal: AbortSignal | undefined;
    const handlers: JobHandlers = {
      hung: {
        timeoutMs: 30,
        handler: (_payload, job) => {
          signal = job.signal;
          return new Promise<void>(() => undefined);
        },
      },
    };
    const id = await enqueue('hung', {}, { runAt: PAST });
    expect(await runOnce({ workerId: 'w', handlers, logger })).toBe('failed');
    expect(await getJob(id)).toMatchObject({ status: 'queued', lockedBy: null });
    expect((await getJob(id))?.lastError).toMatch(/time limit/);
    expect(signal?.aborted).toBe(true);
  });

  it('refreshes its lock while a handler is still running', async () => {
    let lockedAtDuring: Date | null | undefined;
    const id = await enqueue('slow', {}, { runAt: PAST });
    const handlers: JobHandlers = {
      slow: async () => {
        await getPool().query("UPDATE jobs SET locked_at = now() - interval '1 hour'");
        await new Promise((resolve) => setTimeout(resolve, 80));
        lockedAtDuring = (await getJob(id))?.lockedAt;
      },
    };
    expect(await runOnce({ workerId: 'w', handlers, logger, heartbeatMs: 10 })).toBe('done');
    expect(Date.now() - (lockedAtDuring?.getTime() ?? 0)).toBeLessThan(60_000);
  });

  it('stops and leaves the job alone when another worker has taken it over', async () => {
    let aborted = false;
    const id = await enqueue('stolen', {}, { runAt: PAST });
    const handlers: JobHandlers = {
      stolen: async (_payload, job) => {
        await getPool().query("UPDATE jobs SET locked_by = 'other'");
        await new Promise<void>((resolve) => job.signal.addEventListener('abort', () => resolve()));
        aborted = true;
        throw new Error('stopped');
      },
    };
    expect(await runOnce({ workerId: 'w', handlers, logger, heartbeatMs: 10 })).toBe('lost');
    expect(aborted).toBe(true);
    expect(await getJob(id)).toMatchObject({ status: 'running', lockedBy: 'other' });
  });
});

describe('runWorker', () => {
  it('does not pile up abort listeners while the queue is empty', async () => {
    const controller = new AbortController();
    const running = runWorker({
      workerId: 'w',
      handlers: {},
      logger,
      pollMs: 2,
      signal: controller.signal,
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const listeners = getEventListeners(controller.signal, 'abort').length;
    controller.abort();
    await running;
    expect(listeners).toBeLessThanOrEqual(1);
  });
});
