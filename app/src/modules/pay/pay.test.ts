import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { savePreferences } from '@/modules/profile';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { PITCH_PREFERENCES } from '@/test/pitch';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { addPayNote, getPayView, removePayNote } from './index';

const LAKH = 100_000;
let asha: number;
let target: number;
let companies: number[];

/** Five comparable postings at three companies: ₹30 to 52 lakh. */
async function addFive() {
  const pays: [number, number][] = [
    [30, 40],
    [35, 45],
    [38, 48],
    [32, 42],
    [40, 52],
  ];
  for (const [index, [min, max]] of pays.entries()) {
    await addOpenRole({
      companyId: companies[index % 3] as number,
      // One company's postings differ in title: the same one twice would count once.
      title: `Senior Product Manager, ${index < 2 ? 'Payments' : 'Growth'}`,
      pay: { min: min * LAKH, max: max * LAKH },
      postedAt: new Date(`2026-12-0${index + 1}T00:00:00Z`),
    });
  }
}

beforeEach(async () => {
  // The postings below are dated December 2026, and old ones do not count.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-27T06:00:00Z') });
  await resetDatabase();
  asha = await createTestUser('asha');
  companies = [];
  for (const name of ['Alder', 'Birch', 'Cedar', 'Dune']) companies.push(await addCompany(name));
  target = await addOpenRole({
    companyId: companies[3] as number,
    title: 'Senior Product Manager, Checkout',
  });
});
afterEach(() => {
  vi.useRealTimers();
  resetPorts();
});
afterAll(() => closeDb());

describe('what comparable postings state', () => {
  it('gives the lowest and highest stated figure, how many it rests on, their dates and links', async () => {
    await addFive();
    const view = await getPayView(asha, target);
    expect(view?.posted).toBeNull();
    expect(view?.basis).toBe('Senior product roles in Bengaluru');
    expect(view?.noRange).toBeNull();
    expect(view?.range).toMatchObject({
      lowInr: 30 * LAKH,
      highInr: 52 * LAKH,
      period: 'year',
      companyCount: 3,
      hasMonthly: false,
      oldest: new Date('2026-12-01T00:00:00Z'),
      newest: new Date('2026-12-05T00:00:00Z'),
    });
    expect(view?.range?.postings).toHaveLength(5);
    expect(view?.range?.postings[0]).toMatchObject({
      title: 'Senior Product Manager, Growth',
      companyName: 'Birch',
      pay: { min: 40 * LAKH, max: 52 * LAKH, currency: 'INR', interval: 'year' },
      url: expect.stringMatching(/^https:\/\//),
    });
  });

  it('shows no range below five postings, or when they come from fewer than three companies', async () => {
    for (let n = 0; n < 4; n += 1) {
      await addOpenRole({
        companyId: companies[n % 3] as number,
        title: `Senior Product Manager, Team ${n}`,
        pay: { min: 30 * LAKH, max: 40 * LAKH },
      });
    }
    expect(await getPayView(asha, target)).toMatchObject({
      range: null,
      noRange: { reason: 'too_few', found: 4, companies: 3 },
    });
    await getPool().query('UPDATE roles SET company_id = $1 WHERE id <> $2', [
      companies[0],
      target,
    ]);
    await addOpenRole({
      companyId: companies[0] as number,
      title: 'Senior Product Manager',
      pay: { min: 30 * LAKH, max: 40 * LAKH },
    });
    expect(await getPayView(asha, target)).toMatchObject({
      range: null,
      noRange: { reason: 'too_few', found: 5, companies: 1 },
    });
  });

  it('counts monthly pay as twelve months and says so', async () => {
    await addFive();
    await addOpenRole({
      companyId: companies[0] as number,
      title: 'Senior Product Manager',
      pay: { min: 2 * LAKH, max: 5 * LAKH, interval: 'month' },
    });
    expect((await getPayView(asha, target))?.range).toMatchObject({
      lowInr: 24 * LAKH,
      highInr: 60 * LAKH,
      hasMonthly: true,
    });
  });

  it('leaves out every posting that is not like this one', async () => {
    const at = { companyId: companies[0] as number, pay: { min: LAKH, max: 900 * LAKH } };
    // Each has its own title, so none is left out only for repeating another.
    const as = (team: string) => ({ title: `Senior Product Manager, ${team}` });
    await addOpenRole({ ...at, title: 'Senior Backend Engineer' });
    await addOpenRole({ ...at, title: 'Product Manager' });
    await addOpenRole({ ...at, ...as('A'), city: 'Pune' });
    await addOpenRole({ ...at, ...as('B'), pay: { ...at.pay, currency: 'USD' } });
    await addOpenRole({ ...at, ...as('C'), pay: { ...at.pay, interval: 'hour' } });
    await addOpenRole({ ...at, ...as('D'), pay: { ...at.pay, interval: 'unstated' } });
    await addOpenRole({ ...at, ...as('E'), employmentType: 'Contract' });
    await addOpenRole({ ...at, ...as('F'), employmentType: 'Internship' });
    await addOpenRole({ ...at, ...as('G'), isClosed: true });
    // Sample data is made up, so it is never evidence of pay.
    await addOpenRole({ ...at, ...as('H'), provider: 'manual' });
    const { title } = as('I');
    const twin = await addOpenRole({ ...at, title, pay: { min: 30 * LAKH, max: 40 * LAKH } });
    await addOpenRole({ ...at, ...as('J'), duplicateOf: twin });
    expect((await getPayView(asha, target))?.noRange).toEqual({
      reason: 'too_few',
      found: 1,
      companies: 1,
    });
  });

  it('leaves out work that is not full time, whether its label or its title says so', async () => {
    await addFive();
    const pay = { min: LAKH, max: 900 * LAKH };
    for (const [index, odd] of [
      { title: 'Senior Product Manager (Part-time)', employmentType: null },
      { title: 'Senior Product Manager - 6 month contract', employmentType: null },
      { title: 'Senior Product Manager, Maternity Cover', employmentType: null },
      { title: 'Senior Product Manager, Lending', employmentType: 'Fixed-term' },
      { title: 'Senior Product Manager, Cards', employmentType: 'Temporary' },
    ].entries()) {
      await addOpenRole({ ...odd, engagement: null, companyId: companies[index % 3]!, pay });
    }
    // Paid by the month with no word on the kind of work: it could be a contract.
    await addOpenRole({
      title: 'Senior Product Manager, Loans',
      employmentType: null,
      companyId: companies[0]!,
      pay: { ...pay, interval: 'month' },
    });
    expect((await getPayView(asha, target))?.range).toMatchObject({
      postingCount: 5,
      highInr: 52 * LAKH,
    });
  });

  it('never counts the role’s own company posting the same job somewhere else', async () => {
    await addFive();
    for (const title of ['Senior Product Manager, Checkout', 'Senior product manager - CHECKOUT']) {
      await addOpenRole({
        companyId: companies[3]!,
        title,
        provider: 'kaam',
        pay: { min: 60 * LAKH, max: 95 * LAKH },
      });
    }
    expect((await getPayView(asha, target))?.range).toMatchObject({
      postingCount: 5,
      highInr: 52 * LAKH,
    });
    // Another job at the same company is evidence like any other.
    await addOpenRole({
      companyId: companies[3]!,
      title: 'Senior Product Manager, Risk',
      pay: { min: 40 * LAKH, max: 55 * LAKH },
    });
    expect((await getPayView(asha, target))?.range?.postingCount).toBe(6);
  });

  it('counts one posting per company, title and place, whichever board it is on', async () => {
    await addFive();
    const copy = {
      companyId: companies[1]!,
      title: 'Senior Product Manager – growth',
      provider: 'kaam',
      pay: { min: 10 * LAKH, max: 99 * LAKH },
      postedAt: new Date('2026-11-01T00:00:00Z'),
    };
    await addOpenRole(copy);
    expect((await getPayView(asha, target))?.range).toMatchObject({
      postingCount: 5,
      lowInr: 30 * LAKH,
      highInr: 52 * LAKH,
    });
  });

  it('leaves out postings more than twelve months old', async () => {
    await addFive();
    for (const [title, postedAt] of [
      ['Senior Product Manager, Old', '2022-01-01'],
      ['Senior Product Manager, Older than a year', '2025-12-26'],
    ] as const) {
      await addOpenRole({
        companyId: companies[0]!,
        title,
        postedAt: new Date(`${postedAt}T00:00:00Z`),
        pay: { min: LAKH, max: 900 * LAKH },
      });
    }
    expect((await getPayView(asha, target))?.range?.postingCount).toBe(5);
    await addOpenRole({
      companyId: companies[0]!,
      title: 'Senior Product Manager, Recent',
      postedAt: new Date('2025-12-29T00:00:00Z'),
      pay: { min: 30 * LAKH, max: 40 * LAKH },
    });
    expect((await getPayView(asha, target))?.range?.postingCount).toBe(6);
  });

  it('compares a contract only with contracts paid over the same period', async () => {
    await addFive();
    const contract = { employmentType: 'Contract', title: 'Senior Product Manager' };
    for (const [index, max] of [9_000, 10_000, 11_000, 12_000, 14_000].entries()) {
      await addOpenRole({
        ...contract,
        title: `Senior Product Manager, Team ${index}`,
        companyId: companies[index % 3] as number,
        pay: { min: 7_000, max, interval: 'day' },
      });
    }
    await addOpenRole({
      ...contract,
      companyId: companies[0] as number,
      pay: { min: 100_000, max: 300_000, interval: 'month' },
    });
    const byDay = await addOpenRole({
      ...contract,
      companyId: companies[3] as number,
      pay: { min: 8_000, max: 9_000, interval: 'day' },
    });
    const view = await getPayView(asha, byDay);
    expect(view?.basis).toBe('Senior product contracts paid by the day in Bengaluru');
    expect(view?.range).toMatchObject({
      period: 'day',
      lowInr: 7_000,
      highInr: 14_000,
      postingCount: 5,
      hasMonthly: false,
    });
    // One paid by the month has only one other to stand beside.
    const byMonth = await addOpenRole({
      ...contract,
      companyId: companies[3] as number,
      pay: { min: 150_000, max: 200_000, interval: 'month' },
    });
    expect((await getPayView(asha, byMonth))?.noRange).toEqual({
      reason: 'too_few',
      found: 1,
      companies: 1,
    });
    // And the full-time role still rests on the five salaries alone.
    expect((await getPayView(asha, target))?.range).toMatchObject({
      period: 'year',
      postingCount: 5,
    });
  });

  it('never compares the fee for one project', async () => {
    await addFive();
    const project = await addOpenRole({
      companyId: companies[3] as number,
      title: 'Senior Product Manager',
      employmentType: null,
      engagement: 'project',
      pay: { min: null, max: 200_000, interval: 'project' },
    });
    expect(await getPayView(asha, project)).toMatchObject({
      range: null,
      noRange: { reason: 'project' },
    });
  });

  it('leaves out companies Rolish has not reviewed, so nobody can plant a range', async () => {
    await addFive();
    const hiring = await createTestUser('poster', 'hiring');
    const unknown = await addCompany('Unreviewed', { createdBy: hiring });
    await addOpenRole({
      companyId: unknown,
      title: 'Senior Product Manager',
      provider: 'kaam',
      pay: { min: LAKH, max: 900 * LAKH },
    });
    expect((await getPayView(asha, target))?.range).toMatchObject({
      highInr: 52 * LAKH,
      companyCount: 3,
    });
  });

  it('compares a role that is remote in India with other remote ones', async () => {
    const remote = await addOpenRole({
      companyId: companies[3] as number,
      title: 'Senior Product Manager',
      city: null,
      isRemoteIndia: true,
    });
    await addFive();
    expect(await getPayView(asha, remote)).toMatchObject({
      basis: 'Senior product roles that are remote in India',
      noRange: { reason: 'too_few', found: 0 },
    });
  });

  it('says it cannot compare when the title names no kind of work, and gives what the posting says', async () => {
    const odd = await addOpenRole({
      companyId: companies[0] as number,
      title: 'Wizard',
      pay: { min: 10 * LAKH, max: 12 * LAKH },
    });
    expect(await getPayView(asha, odd)).toMatchObject({
      posted: { min: 10 * LAKH, max: 12 * LAKH, currency: 'INR', interval: 'year' },
      basis: null,
      range: null,
      noRange: { reason: 'unclear' },
    });
  });

  it('knows no role that does not exist', async () => {
    expect(await getPayView(asha, 999_999)).toBeNull();
  });

  it('shows a licensed range only when a source is plugged in, apart from the postings', async () => {
    expect((await getPayView(asha, target))?.licensed).toBeNull();
    const asked: unknown[] = [];
    const licensed = {
      lowInr: 1,
      highInr: 2,
      sampleSize: 40,
      asOf: new Date('2026-12-01'),
      sourceName: 'A test source',
      sourceUrl: 'https://pay.example.test/',
    };
    overridePorts({
      payData: { findRange: async (query) => (asked.push(query), licensed) },
    });
    const view = await getPayView(asha, target);
    expect(view?.licensed).toEqual(licensed);
    expect(view?.range).toBeNull();
    expect(asked).toEqual([{ family: 'product', level: 3, cities: ['Bengaluru'] }]);
  });
});

describe('figures the candidate found', () => {
  const note = { lowInr: 38 * LAKH, highInr: 44 * LAKH, period: 'year', source: 'A friend there' };

  it('keeps them for the one who typed them, and lets them be removed', async () => {
    const { noteId } = await addPayNote(asha, target, note);
    expect((await getPayView(asha, target))?.notes).toEqual([
      { id: noteId, ...note, addedAt: expect.any(Date) },
    ]);
    const other = await createTestUser('other');
    expect((await getPayView(other, target))?.notes).toEqual([]);
    await expect(removePayNote(other, noteId)).rejects.toMatchObject({ code: 'not_found' });
    await removePayNote(asha, noteId);
    expect((await getPayView(asha, target))?.notes).toEqual([]);
  });

  it('never counts them into the range', async () => {
    for (let n = 0; n < 6; n += 1) await addPayNote(asha, target, note);
    expect((await getPayView(asha, target))?.noRange).toMatchObject({ found: 0 });
  });

  it.each([
    [{ ...note, lowInr: 50 * LAKH }, /starts higher/],
    [{ ...note, lowInr: 0 }, /whole rupees/],
    [{ ...note, lowInr: 1.5 }, /whole rupees/],
    [{ ...note, lowInr: 38, highInr: 44 }, /less than ₹1 lakh a year/],
    [{ ...note, period: 'hour' }, /period/],
    [{ ...note, source: '  ' }, /where you found/i],
    [null, /./],
  ])('refuses %j', async (input, message) => {
    await expect(addPayNote(asha, target, input)).rejects.toMatchObject({
      code: 'validation',
      message: expect.stringMatching(message),
    });
  });

  it('refuses a role that does not exist and more than twenty for one role', async () => {
    await expect(addPayNote(asha, 999_999, note)).rejects.toMatchObject({ code: 'not_found' });
    for (let n = 0; n < 20; n += 1) await addPayNote(asha, target, note);
    await expect(addPayNote(asha, target, note)).rejects.toMatchObject({ code: 'conflict' });
  });
});

it('says nothing about the candidate’s own minimum', async () => {
  await savePreferences(asha, PITCH_PREFERENCES);
  expect(JSON.stringify(await getPayView(asha, target))).not.toMatch(/4200000|3600000|minimum/i);
});
