import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeJobFeed, fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import { closeDb, getPool } from '@/lib/db';
import { upsertBoardCompany } from '@/modules/companies';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { getRole, getSyncSummary, listSyncRuns, syncCompanyRoles } from './index';

const BOARD = { provider: 'greenhouse', boardToken: 'lanternlabs' } as const;

async function company(token = 'lanternlabs', name = 'Lantern Labs (fictional)') {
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

interface Row {
  id: number;
  external_id: string;
  title: string;
  india_fit: string;
  missed_sync_count: number;
  closed_at: Date | null;
  duplicate_of_role_id: number | null;
  last_seen_at: Date;
  first_seen_at: Date;
}
async function rows(): Promise<Row[]> {
  const result = await getPool().query<Row>(
    `SELECT id, external_id, title, india_fit, missed_sync_count, closed_at,
            duplicate_of_role_id, last_seen_at, first_seen_at
     FROM roles ORDER BY id`,
  );
  return result.rows;
}

let feed: FakeJobFeed;
let companyId: number;
const T1 = new Date('2026-12-20T06:00:00Z');
const T2 = new Date('2026-12-20T18:00:00Z');
const T3 = new Date('2026-12-21T06:00:00Z');
const T4 = new Date('2026-12-21T18:00:00Z');

beforeEach(async () => {
  await resetDatabase();
  feed = new FakeJobFeed();
  overridePorts({ jobFeed: feed });
  companyId = await company();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('syncCompanyRoles', () => {
  it('stores each posting with its places, India fit and pay, and records the run', async () => {
    feed.set(BOARD, [
      fakeFeedRole({
        externalId: 'a',
        title: 'Senior Product Manager',
        locations: ['Bangalore, India', 'Berlin'],
        pay: { min: 3_500_000, max: 4_800_000, currency: 'INR', interval: 'year' },
      }),
      fakeFeedRole({
        externalId: 'b',
        title: 'Support Engineer',
        locations: ['Remote'],
        isRemote: true,
      }),
      fakeFeedRole({ externalId: 'c', title: 'Recruiter', locations: ['London'] }),
    ]);
    const result = await syncCompanyRoles(companyId, { now: T1 });
    expect(result).toMatchObject({
      status: 'succeeded',
      fetched: 3,
      created: 3,
      updated: 0,
      closed: 0,
      reopened: 0,
      changed: true,
    });
    const stored = await rows();
    expect(stored.map((row) => [row.external_id, row.india_fit])).toEqual([
      ['a', 'india'],
      ['b', 'remote_unclear'],
      ['c', 'elsewhere'],
    ]);
    expect(stored[0]?.first_seen_at).toEqual(T1);

    const role = await getRole((stored[0] as Row).id);
    expect(role).toMatchObject({
      title: 'Senior Product Manager',
      companyId,
      companyName: 'Lantern Labs (fictional)',
      indiaFit: 'india',
      isOpen: true,
      lastSeenAt: T1,
      applyUrl: 'https://jobs.example.test/ext-1',
      pay: { min: 3_500_000, max: 4_800_000, currency: 'INR', interval: 'year' },
      locations: [
        { name: 'Bangalore, India', indiaCity: 'Bengaluru', isIndia: true },
        { name: 'Berlin', indiaCity: null, isIndia: false },
      ],
    });

    const runs = await listSyncRuns(companyId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: 'succeeded',
      fetchedCount: 3,
      newCount: 3,
      error: null,
    });
    expect(runs[0]?.finishedAt).toBeInstanceOf(Date);
  });

  it('is idempotent: the same board again adds and changes nothing', async () => {
    feed.set(BOARD, [
      fakeFeedRole({ externalId: 'a' }),
      fakeFeedRole({ externalId: 'b', title: 'Designer' }),
    ]);
    await syncCompanyRoles(companyId, { now: T1 });
    const again = await syncCompanyRoles(companyId, { now: T2 });
    expect(again).toMatchObject({ created: 0, updated: 0, closed: 0, changed: false });
    const stored = await rows();
    expect(stored).toHaveLength(2);
    expect(stored[0]?.first_seen_at).toEqual(T1);
    expect(stored[0]?.last_seen_at).toEqual(T2);
    const { rows: places } = await getPool().query(
      'SELECT id FROM role_locations WHERE deleted_at IS NULL',
    );
    expect(places).toHaveLength(2);
  });

  it('stores the kind of work only when the posting says it, and follows a change', async () => {
    const plain = fakeFeedRole({ externalId: 'a', title: 'Designer', employmentType: null });
    feed.set(BOARD, [plain]);
    await syncCompanyRoles(companyId, { now: T1 });
    const id = (await rows())[0]?.id as number;
    expect(await getRole(id)).toMatchObject({ engagement: null, contractMonths: null });
    feed.set(BOARD, [{ ...plain, title: 'Designer (6 month contract)' }]);
    await syncCompanyRoles(companyId, { now: T2 });
    expect(await getRole(id)).toMatchObject({ engagement: 'contract', contractMonths: 6 });
  });

  it('does not fold a contract posting under a full-time one with the same words', async () => {
    feed.set(BOARD, [
      fakeFeedRole({ externalId: 'a', employmentType: 'Full-time' }),
      fakeFeedRole({ externalId: 'b', employmentType: 'Contract' }),
    ]);
    await syncCompanyRoles(companyId, { now: T1 });
    expect((await rows()).map((row) => row.duplicate_of_role_id)).toEqual([null, null]);
  });

  it('updates a posting whose text or places changed', async () => {
    feed.set(BOARD, [fakeFeedRole({ externalId: 'a', locations: ['Pune'] })]);
    await syncCompanyRoles(companyId, { now: T1 });
    feed.set(BOARD, [
      fakeFeedRole({
        externalId: 'a',
        locations: ['Hyderabad'],
        descriptionText: 'Own the roadmap and pricing.',
      }),
    ]);
    expect(await syncCompanyRoles(companyId, { now: T2 })).toMatchObject({
      updated: 1,
      changed: true,
    });
    const role = await getRole(((await rows())[0] as Row).id);
    expect(role?.descriptionText).toBe('Own the roadmap and pricing.');
    expect(role?.locations.map((place) => place.name)).toEqual(['Hyderabad']);
  });

  it('closes a role only after it is missing from two syncs in a row, and never deletes it', async () => {
    feed.set(BOARD, [
      fakeFeedRole({ externalId: 'a' }),
      fakeFeedRole({ externalId: 'b', title: 'Designer' }),
    ]);
    await syncCompanyRoles(companyId, { now: T1 });
    feed.set(BOARD, [fakeFeedRole({ externalId: 'a' })]);

    expect(await syncCompanyRoles(companyId, { now: T2 })).toMatchObject({
      closed: 0,
      changed: false,
    });
    let b = (await rows())[1] as Row;
    expect([b.missed_sync_count, b.closed_at]).toEqual([1, null]);

    expect(await syncCompanyRoles(companyId, { now: T3 })).toMatchObject({
      closed: 1,
      changed: true,
    });
    b = (await rows())[1] as Row;
    expect(b.closed_at).toEqual(T3);
    expect(b.last_seen_at).toEqual(T1);
    expect((await getRole(b.id))?.isOpen).toBe(false);
    expect(await rows()).toHaveLength(2);
  });

  it('does not count a posting as missing when it is on the board but could not be read', async () => {
    feed.set(BOARD, [
      fakeFeedRole({ externalId: 'a' }),
      fakeFeedRole({ externalId: 'b', title: 'Designer' }),
      fakeFeedRole({ externalId: 'c', title: 'Writer' }),
    ]);
    await syncCompanyRoles(companyId, { now: T1 });
    // b is there but will not fit the table; c is there but the adapter could not read it.
    feed.set(
      BOARD,
      [
        fakeFeedRole({ externalId: 'a' }),
        fakeFeedRole({ externalId: 'b', title: 'x'.repeat(301) }),
      ],
      { skipped: 1, skippedIds: ['c'] },
    );
    for (const now of [T2, T3, T4]) {
      expect(await syncCompanyRoles(companyId, { now })).toMatchObject({ skipped: 2, closed: 0 });
    }
    expect((await rows()).map((row) => [row.missed_sync_count, row.closed_at])).toEqual([
      [0, null],
      [0, null],
      [0, null],
    ]);
  });

  it('closes nothing when a read kept no posting and skipped some: the feed changed shape', async () => {
    feed.set(BOARD, [
      fakeFeedRole({ externalId: 'a' }),
      fakeFeedRole({ externalId: 'b', title: 'Designer' }),
    ]);
    await syncCompanyRoles(companyId, { now: T1 });
    // Every posting unreadable, and not even an id to go by.
    feed.set(BOARD, [], { skipped: 2 });
    for (const now of [T2, T3, T4]) {
      expect(await syncCompanyRoles(companyId, { now })).toMatchObject({
        status: 'succeeded',
        fetched: 0,
        skipped: 2,
        closed: 0,
        changed: false,
      });
    }
    expect((await rows()).map((row) => [row.missed_sync_count, row.closed_at])).toEqual([
      [0, null],
      [0, null],
    ]);

    // A board that is truly empty still closes its roles after two reads.
    feed.set(BOARD, []);
    await syncCompanyRoles(companyId, { now: T4 });
    expect(await syncCompanyRoles(companyId, { now: T4 })).toMatchObject({ closed: 2 });
  });

  it('a role seen again after one miss starts over; one seen after closing reopens', async () => {
    const both = [
      fakeFeedRole({ externalId: 'a' }),
      fakeFeedRole({ externalId: 'b', title: 'Designer' }),
    ];
    const one = [fakeFeedRole({ externalId: 'a' })];
    feed.set(BOARD, both);
    await syncCompanyRoles(companyId, { now: T1 });
    feed.set(BOARD, one);
    await syncCompanyRoles(companyId, { now: T2 });
    feed.set(BOARD, both);
    await syncCompanyRoles(companyId, { now: T3 });
    expect(((await rows())[1] as Row).missed_sync_count).toBe(0);

    feed.set(BOARD, one);
    await syncCompanyRoles(companyId, { now: T3 });
    await syncCompanyRoles(companyId, { now: T4 });
    expect(((await rows())[1] as Row).closed_at).toEqual(T4);
    feed.set(BOARD, both);
    const later = new Date('2026-12-22T06:00:00Z');
    expect(await syncCompanyRoles(companyId, { now: later })).toMatchObject({
      reopened: 1,
      changed: true,
    });
    const b = (await rows())[1] as Row;
    expect([b.closed_at, b.missed_sync_count, b.first_seen_at]).toEqual([null, 0, T1]);
  });

  it('a board that cannot be read is recorded as failed and changes no role', async () => {
    feed.set(BOARD, [fakeFeedRole({ externalId: 'a' })]);
    await syncCompanyRoles(companyId, { now: T1 });
    feed.fail(BOARD);
    for (const now of [T2, T3, T4]) {
      expect(await syncCompanyRoles(companyId, { now })).toMatchObject({
        status: 'failed',
        changed: false,
        error: 'Board is down.',
      });
    }
    const a = (await rows())[0] as Row;
    expect([a.missed_sync_count, a.closed_at]).toEqual([0, null]);
    const runs = await listSyncRuns(companyId);
    expect(runs.map((run) => run.status)).toEqual(['failed', 'failed', 'failed', 'succeeded']);
    expect(runs[0]?.error).toBe('Board is down.');
  });

  it('an unexpected failure is recorded without its detail', async () => {
    feed.fail(BOARD, new Error('secret internal detail'));
    const result = await syncCompanyRoles(companyId, { now: T1 });
    expect(result).toMatchObject({ status: 'failed', error: 'The sync stopped unexpectedly.' });
  });

  it('groups postings with the same title and text; the first is shown with the others under it', async () => {
    const same = { title: 'Account Executive', descriptionText: 'Sell to shops.' };
    feed.set(BOARD, [
      fakeFeedRole({
        ...same,
        externalId: 'a',
        locations: ['Mumbai'],
        applyUrl: 'https://jobs.example.test/a',
      }),
      fakeFeedRole({
        ...same,
        externalId: 'b',
        locations: ['Pune'],
        applyUrl: 'https://jobs.example.test/b',
      }),
      fakeFeedRole({
        ...same,
        externalId: 'c',
        title: 'account executive',
        locations: ['Delhi'],
        applyUrl: 'https://jobs.example.test/c',
      }),
      fakeFeedRole({
        externalId: 'd',
        title: 'Account Executive',
        descriptionText: 'Different text.',
      }),
    ]);
    await syncCompanyRoles(companyId, { now: T1 });
    const stored = await rows();
    const first = (stored[0] as Row).id;
    expect(stored.map((row) => row.duplicate_of_role_id)).toEqual([null, first, first, null]);
    const role = await getRole(first);
    expect(role?.otherPostings).toEqual([
      { id: (stored[1] as Row).id, locations: ['Pune'], applyUrl: 'https://jobs.example.test/b' },
      { id: (stored[2] as Row).id, locations: ['Delhi'], applyUrl: 'https://jobs.example.test/c' },
    ]);
    // A grouped posting on its own points at the one that is shown.
    expect((await getRole((stored[1] as Row).id))?.duplicateOfRoleId).toBe(first);

    // When the shown one closes, the next takes its place.
    feed.set(BOARD, [
      fakeFeedRole({
        ...same,
        externalId: 'b',
        locations: ['Pune'],
        applyUrl: 'https://jobs.example.test/b',
      }),
      fakeFeedRole({
        ...same,
        externalId: 'c',
        title: 'account executive',
        locations: ['Delhi'],
        applyUrl: 'https://jobs.example.test/c',
      }),
    ]);
    await syncCompanyRoles(companyId, { now: T2 });
    await syncCompanyRoles(companyId, { now: T3 });
    const after = await rows();
    expect(after[1]?.duplicate_of_role_id).toBeNull();
    expect(after[2]?.duplicate_of_role_id).toBe((after[1] as Row).id);
  });

  it('leaves out a posting the database could not hold, counts it, and keeps the rest', async () => {
    feed.set(BOARD, [
      fakeFeedRole({ externalId: 'good' }),
      fakeFeedRole({ externalId: 'long-title', title: 'x'.repeat(301) }),
      fakeFeedRole({
        externalId: 'zero-pay',
        pay: { min: 0, max: 0, currency: 'USD', interval: 'year' },
      }),
      fakeFeedRole({
        externalId: 'backwards-pay',
        pay: { min: 9, max: 3, currency: 'USD', interval: 'year' },
      }),
      fakeFeedRole({ externalId: 'not-https', applyUrl: 'http://jobs.example.test/x' }),
      fakeFeedRole({ externalId: 'same-place-twice', locations: ['Pune', 'PUNE'] }),
      fakeFeedRole({ externalId: 'good' }),
    ]);
    const result = await syncCompanyRoles(companyId, { now: T1 });
    // Six left out: five that do not fit, and the second posting with an id already seen.
    expect(result).toMatchObject({ status: 'succeeded', fetched: 1, skipped: 6, created: 1 });
    expect((await rows()).map((row) => row.external_id)).toEqual(['good']);
    expect((await listSyncRuns(companyId))[0]).toMatchObject({ fetchedCount: 1, skippedCount: 6 });
  });

  it('leaves out a posting with a control character in a short field, and keeps the board', async () => {
    feed.set(BOARD, [
      fakeFeedRole({ externalId: 'good' }),
      fakeFeedRole({ externalId: 'nul-title', title: 'Engineer\u0000' }),
      fakeFeedRole({ externalId: 'nul-place', locations: ['Pune\u0000'] }),
      fakeFeedRole({ externalId: 'nul-team', department: 'Data\u0000' }),
      fakeFeedRole({ externalId: 'nul-link', applyUrl: 'https://jobs.example.test/\u0000' }),
      fakeFeedRole({ externalId: 'nul-id\u0000' }),
    ]);
    const result = await syncCompanyRoles(companyId, { now: T1 });
    expect(result).toMatchObject({ status: 'succeeded', fetched: 1, skipped: 5, created: 1 });
    expect((await rows()).map((row) => row.external_id)).toEqual(['good']);
  });

  it('keeps companies apart: the same posting id on two boards is two roles', async () => {
    const other = await company('paperboat', 'Paperboat Systems (fictional)');
    feed.set(BOARD, [fakeFeedRole({ externalId: 'a' })]);
    feed.set({ provider: 'greenhouse', boardToken: 'paperboat' }, [
      fakeFeedRole({ externalId: 'a' }),
    ]);
    await syncCompanyRoles(companyId, { now: T1 });
    await syncCompanyRoles(other, { now: T1 });
    expect(await rows()).toHaveLength(2);
    // One board failing later leaves the other company's roles alone.
    feed.fail(BOARD);
    await syncCompanyRoles(companyId, { now: T2 });
    feed.set({ provider: 'greenhouse', boardToken: 'paperboat' }, []);
    await syncCompanyRoles(other, { now: T2 });
    await syncCompanyRoles(other, { now: T3 });
    const stored = await rows();
    expect(stored.map((row) => row.closed_at !== null)).toEqual([false, true]);
  });

  it('refuses a company that does not exist or has no board', async () => {
    await expect(syncCompanyRoles(companyId + 50)).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('getSyncSummary', () => {
  it('says whether any sync has ever succeeded, and counts open roles', async () => {
    expect(await getSyncSummary()).toEqual({
      lastSucceededAt: null,
      openRoles: 0,
      indiaRoles: 0,
      companiesWithRoles: 0,
    });
    feed.set(BOARD, [
      fakeFeedRole({ externalId: 'a', locations: ['Pune'] }),
      fakeFeedRole({ externalId: 'b', title: 'Recruiter', locations: ['London'] }),
    ]);
    await syncCompanyRoles(companyId, { now: T1 });
    const summary = await getSyncSummary();
    expect(summary).toMatchObject({ openRoles: 2, indiaRoles: 1, companiesWithRoles: 1 });
    expect(summary.lastSucceededAt).toBeInstanceOf(Date);
  });
});

describe('a board read every hour', () => {
  const hour = (hours: number) => new Date(T1.getTime() + hours * 3_600_000);
  const stamp = { etag: '"v1"', lastModified: null };
  const a = fakeFeedRole({ externalId: 'a' });
  const b = fakeFeedRole({ externalId: 'b', title: 'Designer' });
  const sync = (hours: number) => syncCompanyRoles(companyId, { now: hour(hours) });

  it('closes a role after two misses and twelve hours, not after two hours', async () => {
    feed.set(BOARD, [a, b]);
    await sync(0);
    feed.set(BOARD, [a]);
    for (const hours of [1, 2, 11]) expect(await sync(hours)).toMatchObject({ closed: 0 });
    expect(await sync(12)).toMatchObject({ closed: 1 });
  });

  it('sends back the stamp, and takes "unchanged" for seen', async () => {
    feed.set(BOARD, [a, b], { stamp });
    await sync(0);
    const { rows: before } = await getPool().query('SELECT updated_at FROM roles ORDER BY id');
    feed.set(BOARD, [], { isUnchanged: true });
    expect(await sync(1)).toMatchObject({ status: 'succeeded', closed: 0, changed: false });
    expect(feed.asked.map((asked) => asked.stamp)).toEqual([null, stamp]);
    expect((await rows()).map((row) => row.last_seen_at)).toEqual([hour(1), hour(1)]);
    // Being seen is no change: the list of all jobs is not built again for it.
    const { rows: after } = await getPool().query('SELECT updated_at FROM roles ORDER BY id');
    expect(after).toEqual(before);
    // Once a day everything is read again, whatever the board says.
    await sync(25);
    expect(feed.asked.at(-1)?.stamp).toBeNull();
  });

  it('counts "unchanged" as one more miss for a role that was already gone', async () => {
    feed.set(BOARD, [a, b]);
    await sync(0);
    feed.set(BOARD, [a], { stamp });
    await sync(6);
    feed.set(BOARD, [], { isUnchanged: true });
    expect(await sync(7)).toMatchObject({ closed: 0 });
    expect(await sync(13)).toMatchObject({ closed: 1, changed: true });
    expect((await rows()).map((row) => row.closed_at)).toEqual([null, hour(13)]);
  });

  it('keeps no stamp of a read that may have missed something, and closes nothing by it', async () => {
    feed.set(BOARD, [a, b]);
    await sync(0);
    feed.set(BOARD, [a], { isIncomplete: true, stamp });
    await sync(13);
    await sync(26);
    expect((await rows()).map((row) => row.closed_at)).toEqual([null, null]);
    expect(feed.asked.at(-1)?.stamp).toBeNull();
  });

  it('knows which postings it has read, sees them again and opens a closed one', async () => {
    const [one, two] = [
      { ...a, listHash: '1'.repeat(64) },
      { ...b, listHash: '2'.repeat(64) },
    ];
    feed.set(BOARD, [one, two]);
    await sync(0);
    feed.set(BOARD, [], { unchangedIds: ['a'] });
    await sync(13);
    expect(await sync(26)).toMatchObject({ fetched: 1, closed: 1 });
    expect(feed.asked.at(-1)?.known).toEqual(
      new Map([
        ['a', one.listHash],
        ['b', two.listHash],
      ]),
    );
    feed.set(BOARD, [], { unchangedIds: ['a', 'b'] });
    expect(await sync(27)).toMatchObject({ reopened: 1, created: 0, closed: 0, changed: true });
    // Found on the board and not read yet is not gone either.
    feed.set(BOARD, [], { pendingIds: ['a', 'b'] });
    await sync(40);
    expect(await sync(53)).toMatchObject({ closed: 0, hasMore: true });
  });
});

describe('a posting that asks for money', () => {
  const scam = fakeFeedRole({
    externalId: 's',
    listHash: '3'.repeat(64),
    descriptionText: 'Work from home.\nPay a registration fee of Rs. 499 to confirm your seat.',
  });

  it('is not shown, is kept for staff, and is not read again', async () => {
    feed.set(BOARD, [fakeFeedRole({ externalId: 'a' }), scam]);
    expect(await syncCompanyRoles(companyId, { now: T1 })).toMatchObject({ created: 1 });
    const { rows: refused } = await getPool().query(
      'SELECT external_id, reason, quote FROM refused_postings',
    );
    expect(refused).toEqual([
      {
        external_id: 's',
        reason: 'money',
        quote: 'Pay a registration fee of Rs. 499 to confirm your seat.',
      },
    ]);
    feed.set(BOARD, [fakeFeedRole({ externalId: 'a' })], { unchangedIds: ['s'] });
    await syncCompanyRoles(companyId, { now: T2 });
    expect(feed.asked.at(-1)?.known?.get('s')).toBe(scam.listHash);
    expect(await rows()).toHaveLength(1);
  });

  it('goes at once when a job that was shown begins to ask, and may come back', async () => {
    const good = { ...scam, descriptionText: 'Work from home.', listHash: '4'.repeat(64) };
    feed.set(BOARD, [good]);
    await syncCompanyRoles(companyId, { now: T1 });
    feed.set(BOARD, [scam]);
    expect(await syncCompanyRoles(companyId, { now: T2 })).toMatchObject({ closed: 1 });
    feed.set(BOARD, [good]);
    expect(await syncCompanyRoles(companyId, { now: T3 })).toMatchObject({ reopened: 1 });
    expect((await getPool().query('SELECT 1 FROM refused_postings')).rowCount).toBe(0);
  });
});
