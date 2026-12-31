import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { readNewPostings } from '@/modules/job-search/facts';
import { savePreferences, saveProfile } from '@/modules/profile';
import { chooseRoleIds, namesAbroad } from '@/modules/roles';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { getMatchForRole, listMatches, setMatchState } from './index';
import { whereText } from './format';
import { recomputeMatchesForUser } from './recompute';

/** Somebody who asks for a place abroad gets the jobs there; nobody else does. */

const WISHES = {
  roleTitles: ['Product Manager'],
  locations: ['London'],
  isOpenToRemote: false,
  industries: [],
  fundingStages: [],
  companySizes: [],
  noticePeriodDays: null,
  minimumPayInr: null,
  currentPayInr: null,
};
let asha: number;
let company: number;
const add = (more: object) =>
  addOpenRole({ companyId: company, title: 'Product Manager', ...more });
const titles = async (view: 'fits' | 'outside') =>
  (await listMatches(asha, { view })).items.map((item) => item.roleId).sort((a, b) => a - b);
const match = async (locations: string[], more: object = {}) => {
  await savePreferences(asha, { ...WISHES, locations, ...more });
  await recomputeMatchesForUser(asha, { explain: false });
};
const place = async (roleId: number) =>
  (await getMatchForRole(asha, roleId))?.reasons.find((each) => each.dimension === 'location')
    ?.text;

beforeEach(async () => {
  await resetDatabase();
  asha = await createTestUser('asha');
  await saveProfile(asha, { fullName: 'Asha Sample', headline: 'Product', skills: [] }, {});
  company = await addCompany('Lantern (fictional)');
});
afterAll(() => closeDb());

describe('a place abroad', () => {
  it('brings the jobs there, and no others abroad', async () => {
    const london = await add({ abroad: 'GB-London, United Kingdom' });
    const leeds = await add({ abroad: 'Leeds, England' });
    await add({ abroad: 'Berlin, Germany' });
    const pune = await add({ city: 'Pune' });
    const india = await add({ city: null });

    await match(['london, uk', 'Pune']);
    expect(await titles('fits')).toEqual([london, pune, india]);
    expect(await place(london)).toBe('In London, one of your places.');
    expect(await titles('outside')).toEqual([]);

    await match(['UK']);
    expect(await titles('fits')).toEqual([london, leeds]);
    expect(await place(leeds)).toBe('In the United Kingdom, one of your places.');
    // All they asked for is abroad: India is not "perhaps theirs".
    expect(await place(india)).toBe(
      'In India. You asked for United Kingdom and are not open to remote.',
    );
    expect(await titles('outside')).toEqual([pune, india]);
  });

  it('changes nothing for somebody who asked for none', async () => {
    await add({ abroad: 'London' });
    const pune = await add({ city: 'Pune' });
    await match(['Pune']);
    expect(await titles('fits')).toEqual([pune]);
    expect(await titles('outside')).toEqual([]);
  });

  it('finds the place of a further posting of the same job', async () => {
    const pune = await add({ city: 'Pune' });
    await add({ abroad: 'London', duplicateOf: pune });
    await match(['London']);
    expect(await titles('fits')).toEqual([pune]);
    expect(await place(pune)).toBe('In London, one of your places.');
  });

  it('stays within the most that are scored', async () => {
    const all: number[] = [];
    for (let n = 0; n < 4; n += 1) all.push(await add({ abroad: 'London' }));
    await add({ city: 'Pune' });
    await add({ abroad: 'Berlin' });
    await readNewPostings();
    const abroad = await namesAbroad(['London, United Kingdom']);
    expect(abroad).toEqual(['London']);
    const chosen = await chooseRoleIds(
      {
        titles: [{ family: 'product', words: ['product', 'manager'], names: [] }],
        cities: [],
        abroad,
        isOpenToRemote: false,
        levels: [2],
        years: null,
      },
      new Date(),
      3,
    );
    expect(chosen!.length).toBeLessThanOrEqual(3);
    expect(chosen!.every((id) => all.includes(id))).toBe(true);
  });

  it('says where a saved job is, never India for one abroad', async () => {
    const london = await add({ abroad: 'London, United Kingdom' });
    const nowhere = await add({ abroad: 'London' });
    await getPool().query('DELETE FROM role_locations WHERE role_id = $1', [nowhere]);
    await match(['Pune']);
    await setMatchState(asha, london, 'saved');
    await setMatchState(asha, nowhere, 'saved');
    const { items } = await listMatches(asha, { view: 'saved' });
    const where = (id: number) => {
      const { cities, remote, isInIndia } = items.find((item) => item.roleId === id)!;
      return whereText(cities, remote, isInIndia);
    };
    expect(where(london)).toBe('London');
    expect(where(nowhere)).toBe('Place not stated');
  });
});
