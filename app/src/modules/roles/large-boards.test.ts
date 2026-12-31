import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeJobFeed, fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { enqueue } from '@/lib/jobs/queue';
import { registeredHandlers, runOnce } from '@/lib/jobs/worker';
import { getLogger } from '@/lib/logger';
import { upsertBoardCompany } from '@/modules/companies';
import { tryBoardAgain } from '@/modules/stopped-boards';
import { JobFeedError } from '@/ports/job-feed';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { getRole, SCHEDULE_SYNC_JOB, syncCompanyRoles, syncJobFor } from './index';
import { ensureSyncScheduled } from './jobs';

/** The careers sites of large employers: read once a day, in part, and only where welcome. */

const BOARD = { provider: 'oracle', boardToken: 'firm.oraclecloud.com_CX_1' } as const;
const HOUR = 3_600_000;
let feed: FakeJobFeed;
let companyId: number;

beforeEach(async () => {
  await resetDatabase();
  vi.stubEnv('JOB_SOURCES', 'oracle');
  resetConfig();
  feed = new FakeJobFeed();
  overridePorts({ jobFeed: feed });
  companyId = (
    await upsertBoardCompany({
      name: 'Lantern Bank (fictional)',
      websiteDomain: null,
      industry: null,
      fundingStage: null,
      sizeBand: null,
      hqLocation: null,
      hasIndiaPresence: null,
      board: { provider: 'oracle', token: BOARD.boardToken },
      sources: { board: { text: 'Public board' } },
    })
  ).id;
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(async () => {
  await resetDatabase();
  await closeDb();
});

const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
/** One look by the scheduler. Returns how many boards it asked for. */
async function schedule(): Promise<number> {
  await getPool().query('DELETE FROM jobs');
  await enqueue(SCHEDULE_SYNC_JOB, {}, { runAt: ago(1) });
  await runOnce({
    workerId: 'test',
    handlers: registeredHandlers(),
    logger: getLogger(),
    now: new Date(),
  });
  const { rows } = await getPool().query('SELECT id FROM jobs WHERE kind = $1', [
    syncJobFor('oracle'),
  ]);
  return rows.length;
}
const role = async () => {
  const { rows } = await getPool().query<{ id: number }>('SELECT id FROM roles LIMIT 1');
  return getRole(rows[0]!.id);
};

describe('a large employer', () => {
  it('is read once a day, and a small one in every round', async () => {
    feed.set(BOARD, [fakeFeedRole()], { onBoard: 14_613 });
    await syncCompanyRoles(companyId, { now: ago(6) });
    expect(await schedule()).toBe(0);
    await getPool().query('UPDATE role_sync_runs SET started_at = $1', [ago(23)]);
    expect(await schedule()).toBe(1);
    feed.set(BOARD, [fakeFeedRole()], { onBoard: 109 });
    await getPool().query('DELETE FROM role_sync_runs');
    await syncCompanyRoles(companyId, { now: ago(6) });
    expect(await schedule()).toBe(1);
  });

  it('opens the posting for each place', async () => {
    const locations = ['Jaipur, India', 'Pune, India'];
    const placeLinks = { 'Pune, India': 'https://firm.example/job/2' };
    feed.set(BOARD, [fakeFeedRole({ locations, placeLinks })]);
    await syncCompanyRoles(companyId);
    expect(await role()).toMatchObject({
      applyUrl: 'https://jobs.example.test/ext-1',
      locations: [{ name: 'Jaipur, India' }, { name: 'Pune, India' }],
      otherPostings: [{ locations: ['Pune, India'], applyUrl: 'https://firm.example/job/2' }],
    });
    // The posting for Pune was put up anew.
    feed.set(BOARD, [
      fakeFeedRole({
        locations,
        placeLinks: { 'Pune, India': 'https://firm.example/job/3' },
      }),
    ]);
    expect(await syncCompanyRoles(companyId)).toMatchObject({ updated: 1 });
    expect((await role())!.otherPostings).toMatchObject([
      { applyUrl: 'https://firm.example/job/3' },
    ]);
  });

  it('that tells us to stay away is not asked again, and its jobs close after a week', async () => {
    feed.set(BOARD, [fakeFeedRole()]);
    await syncCompanyRoles(companyId, { now: ago(8 * 24) });
    feed.fail(BOARD, new JobFeedError('refused', 'robots.txt does not allow this.'));
    expect(await syncCompanyRoles(companyId)).toMatchObject({ status: 'failed' });
    const asked = feed.calls.length;
    feed.set(BOARD, [fakeFeedRole()]);
    expect(await syncCompanyRoles(companyId)).toMatchObject({
      status: 'failed',
      error: 'robots.txt does not allow this.',
    });
    expect(feed.calls).toHaveLength(asked);
    expect((await role())!.isOpen).toBe(true);
    await schedule();
    expect((await role())!.isOpen).toBe(false);
  });

  it('that refuses stops its whole system, until a person has it tried again', async () => {
    vi.stubEnv('JOB_SOURCES', 'oracle,successfactors');
    resetConfig();
    const add = async (provider: 'oracle' | 'successfactors', token: string) => {
      const facts = { industry: null, fundingStage: null, sizeBand: null, hqLocation: null };
      const { id } = await upsertBoardCompany({
        ...facts,
        name: `${token} (fictional)`,
        websiteDomain: null,
        hasIndiaPresence: null,
        board: { provider, token },
        sources: { board: { text: 'Public board' } },
      });
      feed.set({ provider, boardToken: token }, [fakeFeedRole()]);
      return id;
    };
    const statusOf = async (id: number) => (await syncCompanyRoles(id)).status;
    const other = await add('oracle', 'other.oraclecloud.com_CX_1');
    const first = await add('successfactors', 'careers.first.example');
    const second = await add('successfactors', 'careers.second.example');

    feed.fail(BOARD, new JobFeedError('refused', 'The job board answered 403.', 403));
    await syncCompanyRoles(companyId);
    const asked = feed.calls.length;
    expect(await statusOf(other)).toBe('failed');
    expect(feed.calls).toHaveLength(asked);
    // Another system is read as before, and an employer's own robots.txt stops only that one.
    const rule = new JobFeedError('refused', 'robots.txt', undefined, { isHostRule: true });
    feed.fail({ provider: 'successfactors', boardToken: 'careers.first.example' }, rule);
    expect(await statusOf(first)).toBe('failed');
    expect(await statusOf(second)).toBe('succeeded');

    await tryBoardAgain(companyId);
    expect(await statusOf(other)).toBe('succeeded');
  });

  it('whose company has gone stops nobody else', async () => {
    feed.fail(BOARD, new JobFeedError('refused', 'The job board answered 403.', 403));
    await syncCompanyRoles(companyId);
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO companies (name, board_provider, board_token)
       VALUES ('Tide (fictional)', 'oracle', 'tide.oraclecloud.com_CX_1') RETURNING id`,
    );
    feed.set({ provider: 'oracle', boardToken: 'tide.oraclecloud.com_CX_1' }, [fakeFeedRole()]);
    await getPool().query('UPDATE companies SET deleted_at = now() WHERE id = $1', [companyId]);
    expect(await syncCompanyRoles(rows[0]!.id)).toMatchObject({ status: 'succeeded' });
  });

  it('that is only down is asked again', async () => {
    feed.fail(BOARD, new JobFeedError('busy', 'Slow down.'));
    await syncCompanyRoles(companyId);
    feed.set(BOARD, [fakeFeedRole()]);
    expect(await syncCompanyRoles(companyId)).toMatchObject({ status: 'succeeded', created: 1 });
  });

  it('is left alone when its kind is switched off, and its jobs close at the next start', async () => {
    feed.set(BOARD, [fakeFeedRole()]);
    await syncCompanyRoles(companyId, { now: ago(1) });
    await ensureSyncScheduled('live');
    expect((await role())!.isOpen).toBe(true);
    vi.stubEnv('JOB_SOURCES', '');
    resetConfig();
    await ensureSyncScheduled('live');
    expect((await role())!.isOpen).toBe(false);
    expect(await schedule()).toBe(0);
  });
});
