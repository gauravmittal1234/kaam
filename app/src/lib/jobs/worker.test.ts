import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { createLogger } from '@/lib/logger';
import { resetDatabase } from '@/test/db';
import { enqueue, getJob } from './queue';
import { runOnce, type JobHandlers } from './worker';

const logger = createLogger({ level: 'error', write: () => undefined });
const NOW = new Date('2026-12-25T10:00:00Z');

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
});
