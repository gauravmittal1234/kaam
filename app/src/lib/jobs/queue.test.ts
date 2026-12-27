import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import {
  backoffSeconds,
  claim,
  complete,
  enqueue,
  enqueueUnique,
  fail,
  getJob,
  heartbeat,
  STALE_LOCK_SECONDS,
} from './queue';

const at = (iso: string) => new Date(iso);
const NOW = at('2026-12-25T10:00:00Z');

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

describe('enqueue', () => {
  it('stores a queued job that is due immediately by default', async () => {
    const id = await enqueue('mail.send', { pitchId: 7 });
    const job = await getJob(id);
    expect(job).toMatchObject({
      kind: 'mail.send',
      payload: { pitchId: 7 },
      status: 'queued',
      attemptCount: 0,
      maxAttempts: 5,
    });
  });
});

describe('claim', () => {
  it('returns null when nothing is due', async () => {
    expect(await claim('w1', { now: NOW })).toBeNull();
  });

  it('marks the job running, counts the attempt and records who holds it', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    const job = await claim('w1', { now: NOW });
    expect(job).toMatchObject({ id, status: 'running', attemptCount: 1, lockedBy: 'w1' });
    expect(job?.lockedAt).toEqual(NOW);
  });

  it('takes the job that became due first', async () => {
    await enqueue('later', {}, { runAt: at('2026-12-25T09:30:00Z') });
    await enqueue('earlier', {}, { runAt: at('2026-12-25T09:00:00Z') });
    expect((await claim('w1', { now: NOW }))?.kind).toBe('earlier');
    expect((await claim('w1', { now: NOW }))?.kind).toBe('later');
  });

  it('leaves a job alone until its run time', async () => {
    await enqueue('future', {}, { runAt: at('2026-12-25T10:00:01Z') });
    expect(await claim('w1', { now: NOW })).toBeNull();
    expect((await claim('w1', { now: at('2026-12-25T10:00:01Z') }))?.kind).toBe('future');
  });

  it('only takes the kinds asked for', async () => {
    await enqueue('a', {}, { runAt: NOW });
    expect(await claim('w1', { now: NOW, kinds: ['b'] })).toBeNull();
    expect((await claim('w1', { now: NOW, kinds: ['a', 'b'] }))?.kind).toBe('a');
  });

  it('never hands one job to two workers claiming at the same moment', async () => {
    const ids = await Promise.all(
      Array.from({ length: 5 }, (_, i) => enqueue('burst', { i }, { runAt: NOW })),
    );
    const claims = await Promise.all(
      Array.from({ length: 10 }, (_, i) => claim(`w${i}`, { now: NOW })),
    );
    const got = claims.filter((job) => job !== null).map((job) => job.id);
    expect(got).toHaveLength(5);
    expect(new Set(got)).toEqual(new Set(ids));
  });

  it('skips a row another transaction holds locked instead of waiting for it', async () => {
    const first = await enqueue('locked', {}, { runAt: at('2026-12-25T09:00:00Z') });
    const second = await enqueue('free', {}, { runAt: at('2026-12-25T09:30:00Z') });
    const holder = await getPool().connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM jobs WHERE id = $1 FOR UPDATE', [first]);
      expect((await claim('w1', { now: NOW }))?.id).toBe(second);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
  });

  it('does not take a job that is running with a fresh lock', async () => {
    await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    const soon = new Date(NOW.getTime() + (STALE_LOCK_SECONDS - 1) * 1000);
    expect(await claim('w2', { now: soon })).toBeNull();
  });

  it('takes over a running job whose lock has gone stale', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    const later = new Date(NOW.getTime() + (STALE_LOCK_SECONDS + 1) * 1000);
    expect(await claim('w2', { now: later })).toMatchObject({
      id,
      lockedBy: 'w2',
      attemptCount: 2,
    });
  });

  it('marks a stale job dead instead of running it past its attempt limit', async () => {
    const id = await enqueue('a', {}, { runAt: NOW, maxAttempts: 1 });
    await claim('w1', { now: NOW });
    const later = new Date(NOW.getTime() + (STALE_LOCK_SECONDS + 1) * 1000);
    expect(await claim('w2', { now: later })).toBeNull();
    expect(await getJob(id)).toMatchObject({ status: 'dead', attemptCount: 1 });
  });
});

describe('complete', () => {
  it('marks the job done and releases the lock', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    await complete(id, 'w1', { now: NOW });
    expect(await getJob(id)).toMatchObject({ status: 'done', lockedBy: null, finishedAt: NOW });
    expect(await claim('w1', { now: NOW })).toBeNull();
  });
});

describe('fail', () => {
  it('re-queues with a growing delay and keeps the error', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    expect(await fail(id, 'w1', new Error('upstream 503'), { now: NOW })).toBe('queued');
    const job = await getJob(id);
    expect(job).toMatchObject({ status: 'queued', attemptCount: 1, lastError: 'upstream 503' });
    expect(job?.runAt).toEqual(new Date(NOW.getTime() + backoffSeconds(1) * 1000));
    expect(job?.lockedBy).toBeNull();
  });

  it('marks the job dead once its attempts are used up', async () => {
    const id = await enqueue('a', {}, { runAt: NOW, maxAttempts: 2 });
    let now = NOW;
    await claim('w1', { now });
    expect(await fail(id, 'w1', 'first', { now })).toBe('queued');
    now = new Date(now.getTime() + backoffSeconds(1) * 1000);
    await claim('w1', { now });
    expect(await fail(id, 'w1', 'second', { now })).toBe('dead');
    expect(await getJob(id)).toMatchObject({
      status: 'dead',
      attemptCount: 2,
      lastError: 'second',
    });
    expect(await claim('w1', { now: new Date(now.getTime() + 86_400_000) })).toBeNull();
  });

  it('truncates a very long error message', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    await fail(id, 'w1', 'x'.repeat(5000), { now: NOW });
    expect((await getJob(id))?.lastError).toHaveLength(2000);
  });
});

describe('what is kept of an error', () => {
  const failed = new Error(
    'Failed query: update "outreach_messages" set "body" = $1\nparams: Dear Priya, my private reply text,asha@example.test',
  );
  const failWith = async (error: unknown) => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    await fail(id, 'w1', error, { now: NOW });
    return id;
  };

  it('leaves the values out of a failed database query, and says which query it was', async () => {
    const id = await failWith(failed);
    expect((await getJob(id))?.lastError).toBe(
      'Failed query: update "outreach_messages" set "body" = $1 [values left out]',
    );
  });

  it('leaves them out when the error is wrapped in another, or is only text', async () => {
    for (const error of [new Error(`Sending failed. ${failed.message}`), failed.message]) {
      const kept = (await getJob(await failWith(error)))?.lastError ?? '';
      expect(kept).toContain('Failed query:');
      expect(kept).not.toMatch(/Dear Priya|private|asha/);
    }
  });

  it('masks addresses and removes sign-in values', async () => {
    const id = await failWith(
      new Error('No mailbox asha.k@example.test at /cb?code=4/0abcdefghij'),
    );
    expect((await getJob(id))?.lastError).toBe(
      'No mailbox a***@example.test at /cb?code=[redacted]',
    );
  });

  it('is gone once the job completes', async () => {
    const id = await failWith(new Error('upstream 503'));
    const now = new Date(NOW.getTime() + backoffSeconds(1) * 1000);
    await claim('w1', { now });
    await complete(id, 'w1', { now });
    expect(await getJob(id)).toMatchObject({ status: 'done', lastError: null });
  });

  it('was cut from the rows stored before, by the migration', async () => {
    const add = async (status: string, error: string) =>
      (
        await getPool().query<{ id: number }>(
          `INSERT INTO jobs (kind, status, last_error) VALUES ('old', $1, $2) RETURNING id`,
          [status, error],
        )
      ).rows[0]!.id;
    const dead = await add('dead', failed.message);
    const waiting = await add('queued', `Wrapped. ${failed.message}\nparams: twice`);
    const plain = await add('dead', 'upstream 503');
    const done = await add('done', 'a first try that failed');
    const file = path.resolve('drizzle/20261227_1200_clean_errors_of_jobs.sql');
    const [statements] = readFileSync(file, 'utf8').split('INSERT INTO schema_migrations');
    await getPool().query(statements!);
    const cut = 'Failed query: update "outreach_messages" set "body" = $1 [values left out]';
    expect((await getJob(dead))?.lastError).toBe(cut);
    expect((await getJob(waiting))?.lastError).toBe(`Wrapped. ${cut}`);
    expect((await getJob(plain))?.lastError).toBe('upstream 503');
    expect((await getJob(done))?.lastError).toBeNull();
  });
});

describe('ownership', () => {
  const stale = new Date(NOW.getTime() + (STALE_LOCK_SECONDS + 1) * 1000);

  it('does not let a worker complete a job another worker has taken over', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    await claim('w2', { now: stale });
    expect(await complete(id, 'w1', { now: stale })).toBe(false);
    expect(await getJob(id)).toMatchObject({ status: 'running', lockedBy: 'w2' });
    expect(await complete(id, 'w2', { now: stale })).toBe(true);
  });

  it('does not let a worker fail a job another worker has taken over', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    await claim('w2', { now: stale });
    expect(await fail(id, 'w1', 'late failure', { now: stale })).toBe('lost');
    expect(await getJob(id)).toMatchObject({ status: 'running', lockedBy: 'w2', lastError: null });
  });
});

describe('heartbeat', () => {
  it('keeps a long job from being taken over', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    const beat = new Date(NOW.getTime() + (STALE_LOCK_SECONDS - 10) * 1000);
    expect(await heartbeat(id, 'w1', { now: beat })).toBe(true);
    const afterOldLock = new Date(NOW.getTime() + (STALE_LOCK_SECONDS + 10) * 1000);
    expect(await claim('w2', { now: afterOldLock })).toBeNull();
    expect(await getJob(id)).toMatchObject({ lockedBy: 'w1', attemptCount: 1 });
  });

  it('tells a worker that no longer holds the job', async () => {
    const id = await enqueue('a', {}, { runAt: NOW });
    await claim('w1', { now: NOW });
    expect(await heartbeat(id, 'w2', { now: NOW })).toBe(false);
    await complete(id, 'w1', { now: NOW });
    expect(await heartbeat(id, 'w1', { now: NOW })).toBe(false);
  });
});

describe('backoffSeconds', () => {
  it('doubles from 30 seconds and stops at an hour', () => {
    expect([1, 2, 3, 4].map(backoffSeconds)).toEqual([30, 60, 120, 240]);
    expect(backoffSeconds(20)).toBe(3600);
  });
});

describe('enqueueUnique', () => {
  it('adds nothing while the same work is already waiting', async () => {
    const first = await enqueueUnique('matching.recompute_user', { userId: 7 });
    expect(first).toEqual(expect.any(Number));
    expect(await enqueueUnique('matching.recompute_user', { userId: 7 })).toBeNull();
    // Different work, or the same work for someone else, is its own job.
    expect(await enqueueUnique('matching.recompute_user', { userId: 8 })).not.toBeNull();
    expect(await enqueueUnique('roles.changed', {})).not.toBeNull();
    const { rows } = await getPool().query('SELECT id FROM jobs');
    expect(rows).toHaveLength(3);
  });

  it('adds a new job once the earlier one has started, so a later change is not lost', async () => {
    await enqueueUnique('matching.recompute_user', { userId: 7 });
    await claim('w1', { now: new Date(Date.now() + 1000) });
    expect(await enqueueUnique('matching.recompute_user', { userId: 7 })).not.toBeNull();
  });
});
