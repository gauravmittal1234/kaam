import { afterAll, beforeEach, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { LEVEL_NAMES } from '@/modules/matching';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { followCompany, withKnownPlaces } from './index';
import { NO_OWN_FILTERS, ownQuery, readOwnFilters, readOwnQuery } from './own-filters';
import { filterOwnList } from './own-list';

const now = new Date('2026-12-28T03:00:00Z');
let asha: number;
let lantern: number;
let tide: number;
let pune: number;
let mumbai: number;
let london: number;
let added: number;

beforeEach(async () => {
  await resetDatabase();
  asha = await createTestUser('asha');
  lantern = await addCompany('Lantern Freight (fictional)');
  tide = await addCompany('Tidewater Pay (fictional)');
  pune = await addOpenRole({ companyId: lantern, title: 'Senior Product Manager', city: 'Pune' });
  mumbai = await addOpenRole({ companyId: tide, title: 'Data Analyst', city: 'Mumbai' });
  london = await addOpenRole({
    companyId: tide,
    title: 'Product Manager',
    abroad: 'London, UK',
    pay: { min: 60_000, max: 90_000, currency: 'GBP' },
  });
  // Another one, which is not theirs, and one that only they can see.
  await addOpenRole({ companyId: tide, title: 'Product Manager', city: 'Pune' });
  added = await addOpenRole({ companyId: lantern, title: 'Baker', city: 'Pune' });
  await getPool().query(
    `UPDATE roles SET owner_user_id = $2, provider = 'added', india_fit = 'elsewhere' WHERE id = $1`,
    [added, asha],
  );
});
afterAll(() => closeDb());

const list = async (query: string) =>
  filterOwnList(asha, [pune, mumbai, london, added], withKnownPlaces(readOwnQuery(query)), {
    now,
    levels: LEVEL_NAMES,
  });
const ids = async (query: string) => (await list(query)).ids.sort((a, b) => a - b);

it('has every filter of all jobs, several choices at once, and only over their own list', async () => {
  expect(await ids('')).toEqual([pune, mumbai, london, added]);
  expect(await ids('city=Pune&city=Mumbai')).toEqual([pune, mumbai, added]);
  expect(await ids('kind=product')).toEqual([pune, london]);
  expect(await ids('currency=GBP&from=80')).toEqual([london]);
  const { counts, companies } = await list('city=Pune');
  expect(counts.city).toMatchObject({ Pune: 2, Mumbai: 1, 'London, United Kingdom': 1 });
  expect(companies).toHaveLength(2);
  await followCompany(asha, tide, true);
  expect(await ids('followed=1')).toEqual([mumbai, london]);
});

it('knows a place abroad by its short name', async () => {
  expect(await ids('city=London')).toEqual([london]);
  expect((await list('city=London')).on.map((each) => each.label)).toEqual([
    'London, United Kingdom',
  ]);
});

it('says what taking one off would bring back, when nothing is left', async () => {
  const { on } = await list('city=Pune&kind=data');
  expect(on.map(({ label, left }) => [label, left])).toEqual([
    ['Pune', 1],
    ['Data', 2],
  ]);
});

it('reads and writes the address, and leaves out what means nothing here', () => {
  const filters = readOwnFilters({
    view: 'saved',
    city: ['Pune', 'Goa'],
    where: 'all',
    sort: 'pay',
    saved: '4',
  });
  expect(ownQuery(filters)).toBe('?view=saved&city=Pune&city=Goa');
  expect(ownQuery(NO_OWN_FILTERS)).toBe('');
  expect(readOwnFilters({ view: 'everything', page: '-4' })).toEqual(NO_OWN_FILTERS);
});

it('says how many the filters leave in the lists beside the open one', async () => {
  const found = await filterOwnList(asha, [pune, london], readOwnQuery('?city=Pune'), {
    now,
    levels: LEVEL_NAMES,
    others: [pune, mumbai, added],
  });
  expect(found.total).toBe(1);
  expect(found.counts.city).toEqual({ Pune: 1, 'London, United Kingdom': 1 });
  expect(found.ids.sort((a, b) => a - b)).toEqual([pune, added]);
});
