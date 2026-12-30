import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeJobFeed, fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { registeredHandlers, runOnce } from '@/lib/jobs/worker';
import { enqueue } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import {
  COMPANY_LOGO_JOB,
  COMPANY_SEED_LIST,
  listBoardCompanies,
  upsertBoardCompany,
} from '@/modules/companies';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import {
  ROLES_CHANGED_JOB,
  ROUND_DONE_JOB,
  SCHEDULE_SYNC_JOB,
  SYNC_COMPANY_JOB,
  syncJobFor,
} from './index';
import { ensureSyncScheduled } from './jobs';

let feed: FakeJobFeed;
const pool = getPool();

async function company(name: string, token: string): Promise<number> {
  const { id } = await upsertBoardCompany({
    name,
    websiteDomain: null,
    industry: null,
    fundingStage: null,
    sizeBand: null,
    hqLocation: null,
    hasIndiaPresence: null,
    board: { provider: 'greenhouse', token },
    sources: { board: { text: 'Public board' } },
  });
  return id;
}

/** Run every job that is due at `now`, including ones those jobs add. */
async function drain(now: Date): Promise<void> {
  for (let guard = 0; guard < 50; guard += 1) {
    const outcome = await runOnce({
      workerId: 'test',
      handlers: registeredHandlers(),
      logger: getLogger(),
      now,
    });
    if (outcome === 'idle') return;
  }
  throw new Error('Jobs never ran dry.');
}

const jobs = async () =>
  (
    await pool.query<{
      kind: string;
      status: string;
      payload: Record<string, unknown>;
      run_at: Date;
    }>('SELECT kind, status, payload, run_at FROM jobs ORDER BY id')
  ).rows;

beforeEach(async () => {
  await resetDatabase();
  feed = new FakeJobFeed();
  overridePorts({ jobFeed: feed });
});
afterEach(() => resetPorts());
afterAll(async () => {
  // Leave no queued scheduler behind for whatever uses this database next.
  await resetDatabase();
  await closeDb();
});

const NOW = new Date('2026-12-26T06:00:00Z');
/** Handlers book follow-up work from the real clock, so "later" is an hour from now. */
const later = () => new Date(Date.now() + 60 * 60 * 1000);

describe('the scheduler job', () => {
  it('adds one sync per company with a board, spaced out, and books its own next run', async () => {
    const a = await company('Lantern Labs (fictional)', 'lanternlabs');
    const b = await company('Paperboat Systems (fictional)', 'paperboat');
    await enqueue(SCHEDULE_SYNC_JOB, {}, { runAt: NOW });
    await runOnce({
      workerId: 'test',
      handlers: registeredHandlers(),
      logger: getLogger(),
      now: NOW,
    });

    const queued = (await jobs()).filter((job) => job.status === 'queued');
    const syncs = queued.filter((job) => job.kind === syncJobFor('greenhouse'));
    expect(syncs.map((job) => job.payload)).toEqual([{ companyId: a }, { companyId: b }]);
    expect(syncs[1]?.run_at.getTime()).toBeGreaterThan(syncs[0]?.run_at.getTime() ?? 0);
    const next = queued.filter((job) => job.kind === SCHEDULE_SYNC_JOB);
    expect(next).toHaveLength(1);
    expect(next[0]?.run_at.getTime()).toBeGreaterThan(Date.now() + 60 * 60 * 1000);
  });

  it('one company failing does not stop the others, and is recorded', async () => {
    const a = await company('Lantern Labs (fictional)', 'lanternlabs');
    const b = await company('Paperboat Systems (fictional)', 'paperboat');
    feed.fail({ provider: 'greenhouse', boardToken: 'lanternlabs' });
    feed.set({ provider: 'greenhouse', boardToken: 'paperboat' }, [fakeFeedRole()]);
    await enqueue(SCHEDULE_SYNC_JOB, {}, { runAt: NOW });
    await drain(later());

    const runs = await pool.query<{ company_id: number; status: string; new_count: number }>(
      'SELECT company_id, status, new_count FROM role_sync_runs ORDER BY company_id',
    );
    expect(runs.rows).toEqual([
      { company_id: a, status: 'failed', new_count: 0 },
      { company_id: b, status: 'succeeded', new_count: 1 },
    ]);
    // A board that cannot be read is not retried in a loop: the next scheduled run tries again.
    const failed = (await jobs()).filter((job) => job.status === 'failed' || job.status === 'dead');
    expect(failed).toEqual([]);
  });

  it('running a sync twice changes nothing the second time', async () => {
    const b = await company('Paperboat Systems (fictional)', 'paperboat');
    feed.set({ provider: 'greenhouse', boardToken: 'paperboat' }, [fakeFeedRole()]);
    await enqueue(SYNC_COMPANY_JOB, { companyId: b }, { runAt: NOW });
    await enqueue(SYNC_COMPANY_JOB, { companyId: b }, { runAt: NOW });
    await drain(later());
    const { rows } = await pool.query('SELECT id FROM roles');
    expect(rows).toHaveLength(1);
    const runs = await pool.query<{ new_count: number }>(
      'SELECT new_count FROM role_sync_runs ORDER BY id',
    );
    expect(runs.rows.map((row) => row.new_count)).toEqual([1, 0]);
  });

  it('tells matching once when roles changed, however many companies changed', async () => {
    const a = await company('Lantern Labs (fictional)', 'lanternlabs');
    const b = await company('Paperboat Systems (fictional)', 'paperboat');
    feed.set({ provider: 'greenhouse', boardToken: 'lanternlabs' }, [fakeFeedRole()]);
    feed.set({ provider: 'greenhouse', boardToken: 'paperboat' }, [fakeFeedRole()]);
    await enqueue(SYNC_COMPANY_JOB, { companyId: a }, { runAt: NOW });
    await enqueue(SYNC_COMPANY_JOB, { companyId: b }, { runAt: NOW });
    await drain(later());
    const changed = (await jobs()).filter((job) => job.kind === ROLES_CHANGED_JOB);
    expect(changed).toHaveLength(1);
    expect(changed[0]?.status).toBe('queued');

    // Nothing changed on the next read: no new notice.
    await pool.query(`DELETE FROM jobs WHERE kind = $1`, [ROLES_CHANGED_JOB]);
    await enqueue(SYNC_COMPANY_JOB, { companyId: a }, { runAt: NOW });
    await drain(later());
    expect((await jobs()).filter((job) => job.kind === ROLES_CHANGED_JOB)).toEqual([]);
  });

  it('rejects a payload that is not a company id', async () => {
    await enqueue(
      SYNC_COMPANY_JOB,
      { companyId: 'x; DROP TABLE roles' },
      { runAt: NOW, maxAttempts: 1 },
    );
    await drain(later());
    expect((await jobs())[0]?.status).toBe('dead');
  });
});

describe('a round of reading', () => {
  const run = (now = later()) =>
    runOnce({ workerId: 'test', handlers: registeredHandlers(), logger: getLogger(), now });
  const waiting = async (kind: string) =>
    (await jobs()).filter((job) => job.kind === kind && job.status === 'queued');

  it('tells matching only when its last board has been read', async () => {
    const a = await company('Lantern Labs (fictional)', 'lanternlabs');
    const b = await company('Paperboat Systems (fictional)', 'paperboat');
    feed.set({ provider: 'greenhouse', boardToken: 'lanternlabs' }, [fakeFeedRole()]);
    await enqueue(syncJobFor('greenhouse'), { companyId: a }, { runAt: NOW });
    await run();
    // Another system is slow: its board is still to come.
    await enqueue(syncJobFor('lever'), { companyId: b }, { runAt: later() });
    await pool.query(`UPDATE jobs SET run_at = $2 WHERE kind = $1`, [ROUND_DONE_JOB, NOW]);
    await run(new Date());
    expect(await waiting(ROLES_CHANGED_JOB)).toEqual([]);
    expect(await waiting(ROUND_DONE_JOB)).toHaveLength(1);

    // But a change does not wait for ever.
    await pool.query(`UPDATE role_sync_runs SET finished_at = now() - interval '61 minutes'`);
    await pool.query(`UPDATE jobs SET run_at = $2 WHERE kind = $1 AND status = 'queued'`, [
      ROUND_DONE_JOB,
      NOW,
    ]);
    await run(new Date());
    expect(await waiting(ROLES_CHANGED_JOB)).toHaveLength(1);
  });

  it('says what a worker that stopped had not said', async () => {
    const a = await company('Lantern Labs (fictional)', 'lanternlabs');
    await pool.query(
      `INSERT INTO role_sync_runs (company_id, status, finished_at, new_count)
       VALUES ($1, 'succeeded', now(), 3)`,
      [a],
    );
    await enqueue(SCHEDULE_SYNC_JOB, {}, { runAt: NOW });
    await run(new Date());
    expect(await waiting(ROUND_DONE_JOB)).toHaveLength(1);
  });

  it('goes on soon with a board that had too many new postings for one go', async () => {
    const a = await company('Lantern Labs (fictional)', 'lanternlabs');
    const board = { provider: 'greenhouse', boardToken: 'lanternlabs' } as const;
    feed.set(board, [fakeFeedRole()], { pendingIds: ['x'] });
    await enqueue(syncJobFor('greenhouse'), { companyId: a }, { runAt: NOW });
    await run();
    expect(await waiting(syncJobFor('greenhouse'))).toHaveLength(1);
    // Not when the board stopped answering: that waits for the next round.
    await pool.query('DELETE FROM jobs');
    feed.set(board, [fakeFeedRole()], { pendingIds: ['x'], isCutShort: true });
    await enqueue(syncJobFor('greenhouse'), { companyId: a }, { runAt: NOW });
    await run();
    expect(await waiting(syncJobFor('greenhouse'))).toEqual([]);
  });

  it('drops readings older than 30 days, and keeps the last good one of each company', async () => {
    const a = await company('Lantern Labs (fictional)', 'lanternlabs');
    await pool.query(
      `INSERT INTO role_sync_runs (company_id, status, started_at, finished_at)
       SELECT $1, status, now() - days * interval '1 day', now() - days * interval '1 day'
       FROM (VALUES ('succeeded', 50), ('succeeded', 40), ('failed', 35), ('failed', 2))
         AS v (status, days)`,
      [a],
    );
    await pool.query(
      `INSERT INTO jobs (kind, status, finished_at)
       VALUES ($1, 'done', now() - interval '31 days'), ($1, 'done', now()),
              ('mail.send', 'done', now() - interval '31 days')`,
      [syncJobFor('lever')],
    );
    await enqueue(SCHEDULE_SYNC_JOB, {}, { runAt: NOW });
    await run(new Date());
    const { rows } = await pool.query<{ days: number }>(
      `SELECT round(extract(epoch FROM now() - started_at) / 86400)::int AS days
       FROM role_sync_runs ORDER BY 1`,
    );
    expect(rows.map((row) => row.days)).toEqual([2, 40]);
    const kinds = (await jobs()).filter((job) => job.status === 'done').map((job) => job.kind);
    expect(kinds.sort()).toEqual(['mail.send', syncJobFor('lever'), SCHEDULE_SYNC_JOB].sort());
  });

  it('brings the next round forward when boards are to be read more often', async () => {
    await ensureSyncScheduled('live');
    await pool.query(`UPDATE jobs SET run_at = now() + interval '20 hours' WHERE kind = $1`, [
      SCHEDULE_SYNC_JOB,
    ]);
    await ensureSyncScheduled('live');
    const [next] = await waiting(SCHEDULE_SYNC_JOB);
    expect(next?.run_at.getTime()).toBeLessThan(Date.now() + 6.01 * 60 * 60 * 1000);
  });
});

describe('an employer that was never read', () => {
  const syncs = async () =>
    (await jobs()).filter(
      (job) => job.kind.startsWith(SYNC_COMPANY_JOB) && job.status === 'queued',
    );
  /** A server that has read its boards, with its next round in three hours. */
  async function running() {
    await ensureSyncScheduled('live');
    await pool.query('DELETE FROM jobs WHERE kind <> $1', [SCHEDULE_SYNC_JOB]);
    await pool.query(`UPDATE jobs SET run_at = now() + interval '3 hours'`);
    await pool.query(
      `INSERT INTO role_sync_runs (company_id, status, started_at, finished_at)
       SELECT id, 'failed', now(), now() FROM companies`,
    );
    return (await jobs())[0]!.run_at;
  }

  it('is read at the next start, spaced, once, and the round stays where it was', async () => {
    const round = await running();
    await ensureSyncScheduled('live');
    expect(await syncs()).toEqual([]);
    const a = await company('Lantern Labs (fictional)', 'lanternlabs');
    const b = await company('Paperboat Systems (fictional)', 'paperboat');
    await ensureSyncScheduled('live');
    await ensureSyncScheduled('live');
    const queued = await syncs();
    expect(queued.map((job) => job.payload)).toEqual([{ companyId: a }, { companyId: b }]);
    expect(queued[1]!.run_at.getTime() - queued[0]!.run_at.getTime()).toBe(5000);
    const rounds = (await jobs()).filter((job) => job.kind === SCHEDULE_SYNC_JOB);
    expect(rounds.map((job) => job.run_at)).toEqual([round]);
  });

  it('is left to the round when that is due now', async () => {
    await running();
    await company('Lantern Labs (fictional)', 'lanternlabs');
    await pool.query(`UPDATE jobs SET run_at = now() - interval '1 minute'`);
    await ensureSyncScheduled('live');
    expect(await syncs()).toEqual([]);
  });

  it('is read when its kind of board is switched on', async () => {
    await running();
    vi.stubEnv('JOB_SOURCES', 'oracle');
    resetConfig();
    try {
      await ensureSyncScheduled('live');
      const oracle = (await listBoardCompanies()).filter((one) => one.provider === 'oracle');
      expect(oracle.length).toBeGreaterThan(0);
      expect((await syncs()).map((job) => [job.kind, job.payload])).toEqual(
        oracle.map(({ id }) => [syncJobFor('oracle'), { companyId: id }]),
      );
    } finally {
      vi.unstubAllEnvs();
      resetConfig();
    }
  });
});

describe('ensureSyncScheduled', () => {
  it('books the scheduler once, only when the real job boards are switched on', async () => {
    expect(await ensureSyncScheduled('fake')).toBe(false);
    expect(await ensureSyncScheduled('off')).toBe(false);
    expect(await jobs()).toEqual([]);
    expect(await ensureSyncScheduled('live')).toBe(true);
    expect(await ensureSyncScheduled('live')).toBe(false);
    // Each company it added also gets a look for its logo.
    const kinds = (await jobs()).map((job) => job.kind);
    expect(kinds.filter((kind) => kind !== COMPANY_LOGO_JOB)).toEqual([SCHEDULE_SYNC_JOB]);
    expect(kinds.filter((kind) => kind === COMPANY_LOGO_JOB)).toHaveLength(
      COMPANY_SEED_LIST.filter((company) => company.websiteDomain).length,
    );
  });

  it('fills an empty company list, so a new server has jobs to match against', async () => {
    await ensureSyncScheduled('fake');
    expect(await listBoardCompanies()).toEqual([]);
    await ensureSyncScheduled('live');
    expect(await listBoardCompanies()).toHaveLength(COMPANY_SEED_LIST.length);
  });

  it('keeps what staff changed, and does not bring back a company they took off', async () => {
    await ensureSyncScheduled('live');
    const [renamed, removed] = await listBoardCompanies();
    await pool.query(`UPDATE companies SET name = 'Renamed by staff' WHERE id = $1`, [renamed?.id]);
    await pool.query(`UPDATE companies SET deleted_at = now() WHERE id = $1`, [removed?.id]);
    await ensureSyncScheduled('live');
    const after = await listBoardCompanies();
    expect(after).toHaveLength(COMPANY_SEED_LIST.length - 1);
    expect(after.find((row) => row.id === renamed?.id)?.name).toBe('Renamed by staff');
  });
});
