import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeJobFeed, fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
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
import { ROLES_CHANGED_JOB, SCHEDULE_SYNC_JOB, SYNC_COMPANY_JOB } from './index';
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
    const syncs = queued.filter((job) => job.kind === SYNC_COMPANY_JOB);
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
