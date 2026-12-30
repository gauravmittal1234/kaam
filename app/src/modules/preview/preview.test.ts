import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { createTestUser } from '@/test/users';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { levelFor, readYears } from '@/modules/matching';
import { chooseRoles, nearRoles, type Answers, type OpenRole } from './fit';
import { forgetRoles, isPreviewOn, previewRoles, searchRoles } from './index';

const ANSWERS: Answers = { kind: 'product', years: 6, place: 'Bengaluru', lowestPayInr: null };
let id = 0;
const role = (some: Partial<OpenRole> = {}): OpenRole => ({
  id: ++id,
  companyId: id,
  companyName: 'Lantern (fictional)',
  title: 'Senior Product Manager',
  department: null,
  employmentType: 'Full-time',
  engagement: 'full_time',
  contractMonths: null,
  postedAt: null,
  pay: null,
  indiaCities: ['Bengaluru'],
  isInIndia: true,
  isRemoteIndia: false,
  isRemoteUnclear: false,
  family: 'product',
  level: 3,
  asks: null,
  ...some,
});
const pay = (min: number | null, max: number | null, currency = 'INR') =>
  ({ min, max, currency, interval: 'year' }) as OpenRole['pay'];
const reasons = (some: Partial<OpenRole>, answers: Partial<Answers> = {}) =>
  chooseRoles([role(some)], { ...ANSWERS, ...answers })[0]?.reasons.map((each) => each.text) ??
  null;

describe('the years a posting asks for', () => {
  it.each([
    ['You have 5+ years of experience in product.', { min: 5, max: null }],
    ['3 to 5 years’ relevant experience', { min: 3, max: 5 }],
    ['Experience: 4-7 yrs of hands-on experience', { min: 4, max: 7 }],
    ['Minimum 2 years experience', { min: 2, max: null }],
    ['We have grown for 10 years. Experience matters.', null],
    ['Over 100 years of experience', null],
    ['9 to 3 years of experience', null],
    ['No number here', null],
  ])('%s', (text, asked) => expect(readYears({ title: '', descriptionText: text })).toEqual(asked));
});

describe('which jobs are chosen', () => {
  it('says why, from the four answers only', () => {
    expect(reasons({})).toEqual([
      'Product work, as you asked.',
      'A senior role, usual for 6 years.',
      'In Bengaluru.',
    ]);
    expect(reasons({ asks: { min: 5, max: null } })?.[1]).toBe(
      'Asks for 5+ years. You have 6 years.',
    );
    expect(reasons({ asks: { min: 1, max: 3 }, level: 1 }, { years: 1 })?.[1]).toBe(
      'Asks for 1 to 3 years. You have 1 year.',
    );
    expect(reasons({ isRemoteIndia: true }, { place: 'remote' })?.[2]).toBe('Remote within India.');
    expect(reasons({}, { place: 'anywhere' })).toHaveLength(2);
  });

  it('leaves out another kind of work, level or place', () => {
    expect(reasons({ family: 'sales' })).toBeNull();
    expect(reasons({ family: null })).toBeNull();
    expect(reasons({ level: 5 })).toBeNull();
    expect(reasons({ level: 0 }, { years: 1 })).toBeNull();
    expect(reasons({ asks: { min: 8, max: null } })).toBeNull();
    expect(reasons({ asks: { min: 1, max: 2 } })).toBeNull();
    expect(reasons({ indiaCities: ['Pune'] })).toBeNull();
    expect(reasons({}, { place: 'remote' })).toBeNull();
    expect([0, 1, 2, 5, 9, 14].map(levelFor)).toEqual([1, 1, 2, 3, 4, 5]);
  });

  it('compares pay only where it can, and says so', () => {
    const min = { lowestPayInr: 3_000_000 };
    expect(reasons({ pay: pay(2_500_000, 3_500_000) }, min)).toContain(
      'The posted pay reaches your minimum.',
    );
    expect(reasons({ pay: pay(1_500_000, 2_500_000) }, min)).toBeNull();
    expect(reasons({ pay: pay(50_000, 90_000, 'USD') }, min)).toContain(
      'We could not compare the pay with your minimum.',
    );
    expect(reasons({}, min)).toContain('The posting gives no pay.');
  });

  it('shows five at most, two from one company, and one posting of a job once', () => {
    const many = Array.from({ length: 9 }, () => role());
    expect(chooseRoles(many, ANSWERS)).toHaveLength(5);
    const one = [1, 2, 3].map((n) => role({ companyId: 1, title: `Senior Product Manager ${n}` }));
    expect(chooseRoles(one, ANSWERS)).toHaveLength(2);
    const same = [role({ companyId: 2 }), role({ companyId: 2 })];
    expect(chooseRoles(same, ANSWERS)).toHaveLength(1);
    // The clearest fit first.
    const clear = role({ asks: { min: 5, max: 8 } });
    expect(chooseRoles([...many, clear], ANSWERS)[0]?.roleId).toBe(clear.id);
  });
});

describe('the nearest, when none fits', () => {
  const near = (some: Partial<OpenRole>, answers: Partial<Answers> = {}) =>
    nearRoles([role(some)], { ...ANSWERS, ...answers })[0]?.reasons[0] ?? null;

  it('says first what is different', () => {
    expect(near({}, { place: 'remote' })).toEqual({
      text: 'In Bengaluru, not remote.',
      isFit: false,
      miss: 'place',
    });
    expect(near({ indiaCities: ['Pune', 'Mumbai'] })?.text).toBe(
      'In Pune and Mumbai, not Bengaluru.',
    );
    expect(near({ indiaCities: [], isRemoteIndia: true })?.text).toBe(
      'Remote within India, so it can be done from Bengaluru.',
    );
    expect(near({ indiaCities: [] }, { place: 'remote' })?.text).toBe('In India, not remote.');
    expect(near({ asks: { min: 8, max: null } })?.text).toBe(
      'Asks for 8+ years. You have 6 years.',
    );
    expect(near({ level: 5 })?.text).toBe('A director role, usual for more than 6 years.');
    expect(near({ level: 1 })?.text).toBe('A junior role, usual for fewer than 6 years.');
    expect(near({ pay: pay(1_000_000, 1_500_000) }, { lowestPayInr: 3_000_000 })?.text).toBe(
      'The posted pay is below your minimum.',
    );
  });

  it('leaves out what is not near, and what already fits', () => {
    expect(near({})).toBeNull();
    expect(near({ family: 'sales' }, { place: 'remote' })).toBeNull();
    expect(near({ indiaCities: [], isInIndia: false }, { place: 'remote' })).toBeNull();
    expect(near({ asks: { min: 12, max: null } })).toBeNull();
    expect(near({ level: 0 })).toBeNull();
    // Different in every way is not near.
    expect(
      near(
        { asks: { min: 8, max: null }, pay: pay(1_000_000, 1_500_000) },
        { place: 'remote', lowestPayInr: 3_000_000 },
      ),
    ).toBeNull();
  });

  it('puts the one with the least difference first', () => {
    const far = role({ asks: { min: 8, max: null }, indiaCities: ['Pune'] });
    const other = role({ indiaCities: ['Pune'] });
    const remote = role({ indiaCities: [], isRemoteIndia: true });
    expect(nearRoles([far, other, remote], ANSWERS).map((each) => each.roleId)).toEqual([
      remote.id,
      other.id,
      far.id,
    ]);
  });
});

describe('the page', () => {
  const typed = { kind: 'product', years: '6', place: 'Bengaluru', pay: '' };
  const title = 'Senior Product Manager';
  beforeEach(async () => {
    await resetDatabase();
    forgetRoles();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetConfig();
  });
  afterAll(() => closeDb());

  it('is off until it is turned on', () => {
    vi.stubEnv('PREVIEW_ENABLED', '');
    resetConfig();
    expect(isPreviewOn()).toBe(false);
    vi.stubEnv('PREVIEW_ENABLED', '1');
    resetConfig();
    expect(isPreviewOn()).toBe(true);
  });

  it('shows only what is open, at companies Rolish has reviewed, without contacts', async () => {
    const asha = await createTestUser('asha');
    const good = await addCompany('Lantern (fictional)');
    const unknown = await addCompany('Someone Else', { createdBy: asha });
    const open = await addOpenRole({ companyId: good, title, city: 'Bengaluru' });
    await addOpenRole({ companyId: good, title: `${title}, mail ravi@x.test`, city: 'Bengaluru' });
    await addOpenRole({
      companyId: good,
      title: `${title}, Old`,
      city: 'Bengaluru',
      isClosed: true,
    });
    await addOpenRole({ companyId: unknown, title, city: 'Bengaluru' });
    const shown = await previewRoles(typed);
    expect(shown.map((each) => each.roleId)).toEqual([open]);
    expect(shown[0]).toMatchObject({ companyName: 'Lantern (fictional)', cities: ['Bengaluru'] });
    // The list is kept for some minutes; one that closes meanwhile is gone at once.
    await getPool().query('UPDATE roles SET closed_at = now() WHERE id = $1', [open]);
    expect(await previewRoles(typed)).toEqual([]);
    await addOpenRole({ companyId: good, title: `${title}, New`, city: 'Bengaluru' });
    expect(await previewRoles(typed)).toEqual([]);
    expect(await previewRoles(typed, { now: Date.now() + 6 * 60_000 })).toHaveLength(1);
  });

  it('offers the nearest only when nothing fits', async () => {
    const good = await addCompany('Lantern (fictional)');
    const open = await addOpenRole({ companyId: good, title, city: 'Bengaluru' });
    expect(await searchRoles(typed)).toMatchObject({ roles: [{ roleId: open }], near: [] });
    const wide = await searchRoles({ ...typed, place: 'Pune' });
    expect(wide.roles).toEqual([]);
    expect(wide.near.map((each) => each.roleId)).toEqual([open]);
    await getPool().query('UPDATE roles SET closed_at = now() WHERE id = $1', [open]);
    expect((await searchRoles({ ...typed, place: 'Pune' })).near).toEqual([]);
  });

  it('asks again for an answer it cannot use', async () => {
    for (const [change, message] of [
      [{ kind: 'king' }, 'Choose the kind of work.'],
      [{ years: '-1' }, 'whole number'],
      [{ years: '41' }, '40 years or fewer'],
      [{ place: 'Atlantis' }, 'Choose a city or remote.'],
      [{ pay: 'a lot' }, 'lakh a year'],
      [{ pay: '1800000' }, 'lakh a year'],
      [{ pay: '0' }, 'lakh a year'],
    ] as const)
      await expect(previewRoles({ ...typed, ...change })).rejects.toThrow(message);
    await expect(previewRoles(null)).rejects.toThrow();
    expect(await previewRoles({ ...typed, pay: '18.5 lakh' })).toEqual([]);
  });
});
