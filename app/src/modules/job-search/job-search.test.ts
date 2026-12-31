import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { getCompanyPage, listCompanies } from '@/modules/company-pages';
import { NoticeInDoubt, type Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { readNewPostings } from './facts';
import { fromQuery } from './filters';
import {
  changeSearch,
  followCompany,
  getCatalogue,
  getViewer,
  listFollowedCompanies,
  listNewAtFollowed,
  listSearches,
  lookedAtSearch,
  placeInWords,
  removeSearch,
  saveSearch,
  sawFollowed,
  searchAll,
  setFollowEmail,
  suggestJobs,
} from './index';
import { runJobMail } from './mail';

/** Monday 28 December 2026, at a time on a clock in India. */
const at = (time: string, day = 28) => new Date(`2026-12-${day}T${time}:00+05:30`);
const EVENING = at('20:00', 27);
const MORNING = at('08:30');

let asha: number;
let ravi: number;
let lantern: number;
let tide: number;
let sent: Notice[];

async function open(
  companyId: number,
  title: string,
  {
    seen = at('02:00'),
    text = '',
    ...more
  }: { seen?: Date; text?: string; city?: string } & Partial<
    Parameters<typeof addOpenRole>[0]
  > = {},
) {
  const id = await addOpenRole({ companyId, title, ...more });
  await getPool().query(
    `UPDATE roles SET first_seen_at = $2, description_text = $3, updated_at = now() WHERE id = $1`,
    [id, seen, text],
  );
  return id;
}
const find = async (query: string, now = MORNING) =>
  searchAll(await getCatalogue(now), fromQuery(query), await getViewer(asha), now);
const titles = async (query: string) => (await find(query)).jobs.map((job) => job.title);

beforeEach(async () => {
  await resetDatabase();
  sent = [];
  overridePorts({ notify: { send: async (notice) => void sent.push(notice) } });
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  lantern = await addCompany('Lantern Freight (fictional)');
  tide = await addCompany('Tidewater Pay (fictional)');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('all jobs', () => {
  beforeEach(async () => {
    await open(lantern, 'Product Manager, Billing', {
      city: 'Pune',
      pay: { min: 2_000_000, max: 3_000_000 },
      text: '4+ years of experience. SQL.',
    });
    await open(lantern, 'Data Analyst', { city: 'Mumbai', text: 'Python and SQL' });
    await open(tide, 'Senior Product Manager', { city: 'Pune' });
    await open(tide, 'Product Designer', { city: 'Pune', isClosed: true });
    await readNewPostings();
  });

  it('finds by the start of a word in a title or a company, in any order', async () => {
    expect(await titles('?q=manager+prod')).toHaveLength(2);
    expect(await titles('?q=tidewater')).toEqual(['Senior Product Manager']);
    expect(await titles('?q=nothing+like+it')).toEqual([]);
  });

  it('finds a job under its other names, and by its kind', async () => {
    await open(lantern, 'Tele Sales Executive', { city: 'Pune' });
    await open(lantern, 'Outlet Manager');
    await open(lantern, 'Customer Care Executive');
    await open(lantern, 'Trainee Engineer');
    expect(await titles('?q=telecaller')).toEqual(['Tele Sales Executive']);
    expect(await titles('?q=telecaller+pune')).toEqual(['Tele Sales Executive']);
    expect(await titles('?q=telecaller+chennai')).toEqual([]);
    expect(await titles('?q=store+manager')).toEqual(['Outlet Manager']);
    expect(await titles('?q=customer+support+associate')).toEqual(['Customer Care Executive']);
    expect(await titles('?q=graduate+engineer+trainee')).toEqual(['Trainee Engineer']);
    expect(await titles('?kind=retail')).toEqual(['Outlet Manager']);
  });

  it('counts each choice with the other filters as they are', async () => {
    const { counts, total } = await find('?city=Pune');
    expect(total).toBe(2);
    expect(counts.city).toMatchObject({ Pune: 2, Mumbai: 1 });
    expect(counts.kind).toEqual({ product: 2 });
    expect((await find('?city=Pune&pay=stated')).total).toBe(1);
  });

  it('offers every country and its cities, and shows them wherever the search is', async () => {
    const abroad = async (title: string, name: string) => {
      const id = await open(lantern, title, { city: undefined });
      await getPool().query(`UPDATE roles SET india_fit = 'elsewhere' WHERE id = $1`, [id]);
      await getPool().query(
        `INSERT INTO role_locations (role_id, name, is_india, position) VALUES ($1, $2, false, 0)`,
        [id, name],
      );
    };
    await abroad('Baker', 'London, UK, United Kingdom');
    await abroad('Miller', 'UK - Leeds');
    await abroad('Cook', 'US-NY-New York');

    const near = await find('');
    expect(near.total).toBe(3);
    expect(near.counts.country).toEqual({ India: 3, 'United Kingdom': 2, 'United States': 1 });
    expect(near.counts.city).toMatchObject({ Pune: 2, 'London, United Kingdom': 1 });
    expect((await find('?where=all')).total).toBe(6);

    // Asked for by name, it is shown without "Everywhere" too.
    expect(await titles('?country=United+Kingdom')).toHaveLength(2);
    // A city narrows its own country, and stands beside another.
    const both = '?country=United+Kingdom&city=London%2C+United+Kingdom';
    expect(await titles(both)).toEqual(['Baker']);
    expect((await titles(`${both}&country=United+States`)).sort()).toEqual(['Baker', 'Cook']);
    expect((await titles('?country=India&city=Pune&country=United+States')).sort()).toEqual([
      'Cook',
      'Product Manager, Billing',
      'Senior Product Manager',
    ]);
    expect(await titles('?where=all&q=united+kingdom')).toHaveLength(2);
    expect(fromQuery('?country=India').country).toEqual(['India']);
  });

  it('filters by what the posting says of years and skills', async () => {
    expect(await titles('?skill=SQL')).toHaveLength(2);
    expect(await titles('?years=3-5')).toEqual(['Product Manager, Billing']);
  });

  it('compares pay only within one currency, rupees first unless another is chosen', async () => {
    const paid = (title: string, pay: object) =>
      open(tide, title, { city: 'Pune', pay: pay as { min: number; max: number } });
    await paid('Top', { min: 100_000, max: 200_000, currency: 'USD', interval: 'year' });
    await paid('Low', { min: 50_000, max: 60_000, currency: 'USD', interval: 'year' });
    await paid('Hourly', { min: 90, max: 900, currency: 'USD', interval: 'hour' });
    await paid('Euro', { min: 900_000, max: 900_000, currency: 'EUR', interval: 'year' });
    const all = await find('?sort=pay');
    expect(all.jobs.slice(0, 4).map((job) => job.title)).toEqual([
      'Product Manager, Billing',
      'Top',
      'Low',
      'Euro',
    ]);
    expect(await titles('?sort=pay&currency=EUR')).toEqual(['Euro']);
    expect(all.counts.currency).toEqual({ INR: 1, USD: 3, EUR: 1 });
    expect(all.counts.payFrom).toMatchObject({ 'INR-20': 1, 'INR-30': 1 });
    const usd = await find('?currency=USD&from=100');
    expect(usd.jobs.map((job) => job.title)).toEqual(['Top']);
    expect(usd.counts.payFrom).toMatchObject({ 'USD-60': 2, 'USD-200': 1 });
    // A band of another currency is not understood, and a link from before still is.
    expect(fromQuery('?currency=USD&from=30').payFrom).toBeNull();
    expect(await titles('?from=30')).toEqual(['Product Manager, Billing']);
  });

  it('has a choice for the jobs that say nothing of a group', async () => {
    await open(tide, 'Wizard of Light', { city: 'Pune' });
    await open(tide, 'Marketing Intern', { city: 'Pune' });
    await open(tide, 'Teller', { city: 'Pune', employmentType: 'Part time' });
    await readNewPostings();
    expect(await titles('?kind=none')).toContain('Wizard of Light');
    expect(await titles('?work=internship')).toEqual(['Marketing Intern']);
    expect(await titles('?work=part_time')).toEqual(['Teller']);
    const { counts, total } = await find('');
    for (const key of ['kind', 'work', 'years', 'stage', 'size', 'industry'] as const) {
      expect(Object.values(counts[key]).reduce((sum, each) => sum + each, 0)).toBe(total);
      expect((await find(`?${key}=none`)).total).toBe(counts[key].none ?? 0);
    }
  });

  it('keeps every choice that was ticked, also the thirteenth', () => {
    const many = Array.from({ length: 13 }, (_, n) => `skill=S${n}`).join('&');
    expect(fromQuery(`?${many}`).skill).toHaveLength(13);
  });

  it('reads a place among the words that were typed', async () => {
    const id = await open(lantern, 'Sales Manager', { abroad: 'London' });
    const { open: jobs } = await getCatalogue(MORNING);
    const london = { city: 'London, United Kingdom' };
    expect(placeInWords('london', jobs)).toEqual({ q: '', place: london });
    expect(placeInWords('sales manager in London', jobs)).toEqual({
      q: 'sales manager',
      place: london,
    });
    expect(placeInWords('uk', jobs)).toEqual({ q: '', place: { country: 'United Kingdom' } });
    expect(placeInWords('Pune', jobs)).toEqual({ q: '', place: { city: 'Pune' } });
    // The search finds these by their words, or there is no job there.
    expect(placeInWords('telecaller pune', jobs)).toBeNull();
    expect(placeInWords('Berlin', jobs)).toBeNull();
    expect((await suggestJobs('lond'))[0]).toMatchObject({
      kind: 'place',
      count: 1,
      place: london,
    });
    expect((await getCatalogue(MORNING)).byId.has(id)).toBe(true);
  });

  it('suggests titles, companies and skills there are jobs for', async () => {
    expect((await suggestJobs('prod')).map((one) => one.label)).toContain('Product Manager');
    expect((await suggestJobs('lant')).find((one) => one.kind === 'company')).toMatchObject({
      companyId: lantern,
      count: 2,
    });
    expect(await suggestJobs({ not: 'words' })).toEqual([]);
  });

  it('never shows a job somebody added for themselves', async () => {
    const id = await open(lantern, 'Product Secret', { city: 'Pune' });
    await getPool().query(
      "UPDATE roles SET owner_user_id = $2, india_fit = 'elsewhere', provider = 'added' WHERE id = $1",
      [id, ravi],
    );
    expect((await getCatalogue(MORNING)).byId.has(id)).toBe(false);
  });
});

describe('the list, when only what changed is read again', () => {
  const look = async () => {
    const {
      jobs,
      open: now,
      byId,
    } = await getCatalogue(new Date(), {
      small: 1,
      patience: 0,
    });
    expect(byId.size).toBe(jobs.length);
    return now.map((job) => `${job.title}: ${job.cities.join(', ')}`).sort();
  };
  const change = (words: string, values: unknown[]) =>
    getPool().query(`UPDATE roles SET updated_at = now(), ${words}`, values);

  it('follows a job that comes, changes, closes or is posted twice', async () => {
    const first = await open(lantern, 'Teller', { city: 'Pune' });
    const second = await open(lantern, 'Clerk', { city: 'Surat' });
    expect(await look()).toEqual(['Clerk: Surat', 'Teller: Pune']);
    const third = await open(tide, 'Guard', { city: 'Kochi' });
    await change('title = $2 WHERE id = $1', [second, 'Senior Clerk']);
    expect(await look()).toEqual(['Guard: Kochi', 'Senior Clerk: Surat', 'Teller: Pune']);
    // The second is the first in another place, and then a job of its own again.
    await change('duplicate_of_role_id = $2 WHERE id = $1', [second, first]);
    expect(await look()).toEqual(['Guard: Kochi', 'Teller: Pune, Surat']);
    await change('duplicate_of_role_id = NULL WHERE id = $1', [second]);
    expect(await look()).toEqual(['Guard: Kochi', 'Senior Clerk: Surat', 'Teller: Pune']);
    await change('closed_at = now() WHERE id = $1', [third]);
    expect(await look()).toEqual(['Senior Clerk: Surat', 'Teller: Pune']);
    await getPool().query('UPDATE companies SET deleted_at = now(), updated_at = now()');
    expect(await look()).toEqual([]);
  });

  it('is shown as it was while the changes are read, for a minute at most', async () => {
    await open(lantern, 'Teller', { city: 'Pune' });
    await look();
    await open(lantern, 'Clerk', { city: 'Surat' });
    const now = new Date(Date.now() + 1000);
    expect((await getCatalogue(now, { small: 1 })).open).toHaveLength(1);
    expect((await getCatalogue(now, { small: 1, patience: 0 })).open).toHaveLength(2);
  });

  it('reads everything again when a change slipped by', async () => {
    await open(lantern, 'Teller', { city: 'Pune' });
    await look();
    const late = await open(lantern, 'Clerk', { city: 'Surat' });
    await getPool().query("UPDATE roles SET updated_at = now() - interval '2 days' WHERE id = $1", [
      late,
    ]);
    expect(await look()).toEqual(['Clerk: Surat', 'Teller: Pune']);
  });
});

describe('kept searches', () => {
  it('say how many are new since they were last opened, and belong to one person', async () => {
    const { id } = await saveSearch(
      asha,
      { name: 'Pune', query: '?city=Pune&page=3&evil=1', email: 'off' },
      { now: EVENING },
    );
    await open(lantern, 'Product Manager', { city: 'Pune' });
    const [kept] = await listSearches(asha, { now: MORNING });
    expect(kept).toMatchObject({ query: '?city=Pune', newCount: 1, total: 1 });
    await lookedAtSearch(asha, id, { now: MORNING });
    expect((await listSearches(asha, { now: MORNING }))[0]!.newCount).toBe(0);

    await expect(changeSearch(ravi, id, { name: 'Mine' })).rejects.toThrow('not there');
    await expect(removeSearch(ravi, id)).rejects.toThrow('not there');
    await removeSearch(asha, id);
    expect(await listSearches(asha)).toEqual([]);
  });

  it('cannot be kept empty', async () => {
    await expect(saveSearch(asha, { name: 'All', query: '?page=2', email: 'off' })).rejects.toThrow(
      'choose a filter',
    );
  });
});

describe('the email about new jobs', () => {
  const keep = (email: string) =>
    saveSearch(asha, { name: 'Pune', query: '?city=Pune', email }, { now: EVENING });

  it('goes out once a day, only when ticked and only with something new', async () => {
    await keep('off');
    await keep('daily');
    expect(await runJobMail({ now: MORNING })).toBe(0);
    await open(lantern, 'Product Manager', { city: 'Pune', seen: at('10:00') });
    // Tuesday: what came on Monday is new.
    expect(await runJobMail({ now: at('08:40', 29) })).toBe(1);
    expect(await runJobMail({ now: at('09:10', 29) })).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toContain('Product Manager, Lantern Freight (fictional)');
    expect(sent[0]!.body).toMatch(/\/stop-job-emails\/\S{20,}/);
    expect(sent[0]!.body).not.toMatch(/asha/i);
  });

  it('is silent for a paused search', async () => {
    const { id } = await keep('daily');
    await changeSearch(asha, id, { isPaused: true }, { now: EVENING });
    await open(lantern, 'Product Manager', { city: 'Pune' });
    expect(await runJobMail({ now: MORNING })).toBe(0);
  });

  it('tells a job once that a search and a followed company both have', async () => {
    await keep('daily');
    await followCompany(asha, lantern, true, { now: EVENING });
    await setFollowEmail(asha, 'daily', { now: EVENING });
    await open(lantern, 'Product Manager', { city: 'Pune' });
    expect(await runJobMail({ now: MORNING })).toBe(1);
    expect(sent[0]!.body.match(/\/matches\/\d+/g)).toHaveLength(1);
  });

  it('is tried again when it did not go, and not when that is in doubt', async () => {
    await keep('daily');
    await open(lantern, 'Product Manager', { city: 'Pune' });
    let error: Error = new Error('down');
    overridePorts({ notify: { send: () => Promise.reject(error) } });
    expect(await runJobMail({ now: MORNING })).toBe(0);
    error = new NoticeInDoubt('timeout');
    expect(await runJobMail({ now: at('08:45') })).toBe(1);
    expect(await runJobMail({ now: at('09:00') })).toBe(0);
  });
});

describe('companies', () => {
  it('lists the followed ones with jobs, those with something new first', async () => {
    await open(tide, 'Product Manager', { seen: at('10:00', 27) });
    await open(lantern, 'Designer', { seen: at('10:00', 27) });
    await followCompany(asha, lantern, true, { now: EVENING });
    await followCompany(asha, tide, true, { now: EVENING });
    await open(tide, 'Data Analyst');
    expect(await listFollowedCompanies(asha, { now: MORNING })).toMatchObject([
      { id: tide, newCount: 1, total: 2 },
      { id: lantern, newCount: 0, total: 1 },
    ]);
    expect(await listFollowedCompanies(ravi, { now: MORNING })).toEqual([]);
  });

  it('a followed one brings its new jobs to Home until they were seen', async () => {
    await followCompany(asha, lantern, true, { now: EVENING });
    await open(lantern, 'Product Manager');
    await open(tide, 'Product Manager');
    expect(await listNewAtFollowed(asha, { now: MORNING })).toHaveLength(1);
    expect(await listNewAtFollowed(ravi, { now: MORNING })).toEqual([]);
    await sawFollowed(asha, lantern, { now: MORNING });
    expect(await listNewAtFollowed(asha, { now: MORNING })).toEqual([]);
  });

  it('one somebody added for themselves is in no directory and has no page', async () => {
    const own = await addCompany('Private Place (fictional)', { createdBy: ravi });
    const viewer = await getViewer(asha);
    const names = (await listCompanies(viewer)).map((company) => company.name);
    expect(names).not.toContain('Private Place (fictional)');
    expect(await getCompanyPage(own)).toBeNull();
    await expect(followCompany(asha, own, true)).rejects.toThrow();
  });
});
