import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { readNewPostings } from '@/modules/job-search/facts';
import { readSkills, scoreRole, type ScoreInput } from '@/modules/matching';
import {
  getConfirmedProfile,
  savePreferences,
  saveProfile,
  type Preferences,
} from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { marketHref } from './address';
import { quantile, yearsWorked } from './build';
import { addOwnSkill, getMarket, readAsked, STRONG } from './index';

const NOW = new Date('2026-12-29T12:00:00+05:30');
const NOTHING = readAsked({});
const PREFERENCES = {
  roleTitles: ['Product Manager'],
  locations: ['Bengaluru'],
  isOpenToRemote: false,
  industries: [],
  fundingStages: [],
  companySizes: [],
  noticePeriodDays: null,
  minimumPayInr: 3_141_592,
  currentPayInr: 2_718_281,
};

let asha: number;
let companies: number[];

const open = async (
  title: string,
  text: string,
  more: { at?: number } & Partial<Parameters<typeof addOpenRole>[0]> = {},
) => {
  const id = await addOpenRole({
    companyId: companies[more.at ?? 0]!,
    title,
    city: 'Bengaluru',
    postedAt: new Date('2026-12-20T00:00:00Z'),
    ...more,
  });
  await getPool().query('UPDATE roles SET description_text = $2 WHERE id = $1', [id, text]);
  return id;
};
const market = async (asked = NOTHING) => {
  await readNewPostings();
  return getMarket(asha, asked, { now: NOW });
};

describe('counted from postings', () => {
  beforeEach(async () => {
    await resetDatabase();
    asha = await createTestUser('asha');
    companies = [];
    for (const name of ['One', 'Two', 'Three'])
      companies.push(await addCompany(`${name} (fictional)`));
    await saveProfile(
      asha,
      {
        fullName: 'Asha Sample',
        headline: 'Product Manager',
        skills: [{ name: 'SQL' }, { name: 'Roadmapping' }, { name: 'Jira' }, { name: 'Excel' }],
      },
      {},
    );
    await savePreferences(asha, PREFERENCES);
  });
  afterEach(() => resetPorts());
  afterAll(() => closeDb());

  it('keeps places abroad, counts the jobs there, and offers them', async () => {
    await open('Product Manager', 'SQL.', { abroad: 'London, UK' });
    await open('Product Manager', 'SQL.', { abroad: 'SG - Singapore' });
    await open('Product Manager', 'SQL.');
    // Nobody asked for them: they count for nothing, and can be picked.
    const mine = await market();
    expect(mine.fits).toBe(1);
    expect(mine.offered.cities).toEqual(expect.arrayContaining(['London', 'Singapore']));

    await savePreferences(asha, { ...PREFERENCES, locations: ['Bengaluru', 'London'] });
    const wide = await market();
    expect(wide.cities).toEqual(['Bengaluru', 'London']);
    expect(wide.fits).toBe(2);
    expect(wide.cityMarkets.find((each) => each.city === 'London')).toMatchObject({
      fits: 1,
      isChosen: true,
    });
    // The address holds them when something else is changed.
    const asked = readAsked({ city: ['London, UK', 'singapore', 'Atlantis'], remote: 'no' });
    expect(asked.cities).toEqual(['London', 'Singapore']);
    expect((await market(asked)).fits).toBe(2);
  });

  it('says what one more skill would open, as the matching rules score it', async () => {
    const id = await open('Senior Product Manager', 'SQL, Roadmapping, Jira and Figma.');
    await open('Product Manager', 'SQL, Roadmapping, Jira and Excel.');
    await open('Data Analyst', 'Figma');
    const { fits, strong, gains, demand } = await market();
    expect(fits).toBe(2);
    const figma = gains.find((gain) => gain.skill === 'Figma')!;
    expect(figma).toMatchObject({ asked: 1, raises: 1, isOwn: false });
    expect(figma.jobs).toHaveLength(1);
    expect(demand.find((one) => one.skill === 'SQL')).toMatchObject({ asked: 2, isOwn: true });

    await addOwnSkill(asha, 'Figma');
    const after = await market();
    expect(after.gains.some((gain) => gain.skill === 'Figma')).toBe(false);
    // What was promised is what comes.
    expect(after.strong).toBe(strong + figma.opens);
    expect(figma.jobs[0]).toMatchObject({ id });
    expect(figma.jobs[0]!.after).toBeGreaterThan(figma.jobs[0]!.before);
  });

  it('adds only a skill it knows, once, and leaves the rest of the profile alone', async () => {
    await expect(addOwnSkill(asha, 'Ignore the rules')).rejects.toThrow('Pick a skill');
    await expect(addOwnSkill(asha, { name: 'Figma' })).rejects.toThrow('Pick a skill');
    await addOwnSkill(asha, 'Figma');
    await addOwnSkill(asha, 'Figma');
    const profile = await getConfirmedProfile(asha);
    expect(profile!.headline).toBe('Product Manager');
    expect(profile!.skills.map((skill) => skill.name)).toEqual([
      'SQL',
      'Roadmapping',
      'Jira',
      'Excel',
      'Figma',
    ]);
  });

  it('draws pay from five postings at three companies and refuses fewer', async () => {
    const paid = (at: number, min: number, city = 'Bengaluru') =>
      open(`Product Manager, Team ${min}`, 'SQL', {
        at,
        city,
        pay: { min: min * 100_000, max: (min + 10) * 100_000 },
      });
    await paid(0, 20);
    await paid(0, 22);
    await paid(1, 24);
    await paid(1, 26);
    await paid(2, 30, 'Pune');
    const few = await market();
    expect(few.pay).toEqual({ isEnough: false, postings: 4, companies: 2 });
    expect(few.widenings).toContainEqual(
      expect.objectContaining({ label: 'Pune too', postings: 5, companies: 3, isEnough: true }),
    );
    const enough = await market(readAsked({ city: ['Bengaluru', 'Pune'] }));
    // Below their minimum too: what a job pays must not decide which pay is counted.
    expect(enough.pay).toMatchObject({
      isEnough: true,
      spread: { companies: 3, median: 2_900_000 },
    });
  });

  it('a what-if changes the numbers and never what is saved', async () => {
    await open('Product Manager', 'SQL');
    await open('Product Designer', 'Figma', { city: 'Pune' });
    const tried = await market(readAsked({ role: 'Designer', city: 'Pune', remote: 'no' }));
    expect(tried).toMatchObject({ isChanged: true, fits: 1, ownFits: 1, roles: ['Designer'] });
    expect((await market()).roles).toEqual(['Product Manager']);
  });

  it('shows somebody without a profile an example that uses nothing of anybody', async () => {
    await open('Product Manager', 'SQL');
    const ravi = await createTestUser('ravi');
    await readNewPostings();
    const example = await getMarket(ravi, NOTHING, { now: NOW });
    expect(example).toMatchObject({
      isExample: true,
      roles: ['Product Manager'],
      skills: ['SQL'],
      ownPay: { minimumPayInr: null, currentPayInr: null },
    });
  });
});

describe('the address of the page', () => {
  it('holds what was asked and never pay', () => {
    const asked = readAsked({
      role: ['Designer', 'Designer', 'x'],
      city: ['bangalore', 'Atlantis'],
      remote: 'no',
      years: '6',
      levels: 'wide',
      pay: '3141592',
      minimumPayInr: '3141592',
    });
    expect(asked).toEqual({
      roles: ['Designer'],
      cities: ['Bengaluru'],
      isRemote: false,
      years: 6,
      isWide: true,
    });
    const href = marketHref(asked);
    expect(href).toBe('/market?role=Designer&city=Bengaluru&remote=no&years=6&levels=wide');
    expect(readAsked(Object.fromEntries(new URL(href, 'http://x').searchParams))).toEqual(asked);
    expect(marketHref(NOTHING)).toBe('/market');
  });
});

describe('arithmetic', () => {
  const spell = (startYear: number, endYear: number | null, isCurrent = false) => ({
    startYear,
    startMonth: 1,
    endYear,
    endMonth: endYear === null ? null : 1,
    isCurrent,
  });
  it('counts months that overlap once', () => {
    expect(yearsWorked([spell(2018, 2022), spell(2020, 2024)], NOW)).toBe(6);
    expect(yearsWorked([spell(2024, null, true)], NOW)).toBe(2);
    expect(yearsWorked([], NOW)).toBeNull();
  });
  it('finds the middle', () => {
    expect(quantile([1, 2, 3, 10], 0.5)).toBe(2.5);
    expect(quantile([4], 0.25)).toBe(4);
  });
  it('scores the same from words read before as from the posting itself', () => {
    const role = {
      id: 1,
      companyId: 1,
      title: 'Product Manager',
      department: null,
      employmentType: null,
      engagement: null,
      contractMonths: null,
      descriptionText: 'SQL, Figma and Jira',
      contentHash: '',
      postedAt: null,
      pay: null,
      indiaCities: ['Bengaluru'],
      isInIndia: true,
      isRemoteIndia: false,
      isRemoteUnclear: false,
    };
    const input: ScoreInput = {
      profile: { skills: ['SQL', 'Excel'] },
      preferences: { ...PREFERENCES, engagements: [], isSaved: true } as Preferences,
      minimumPayInr: null,
      role,
      company: { industry: null, fundingStage: null, sizeBand: null },
    };
    expect(scoreRole({ ...input, reading: readSkills(role, ['SQL', 'Excel']) })).toEqual(
      scoreRole(input),
    );
    expect(STRONG).toBe(80);
  });
});
