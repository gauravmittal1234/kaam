import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { readNewPostings } from '@/modules/job-search/facts';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { chooseRoleIds, type RoleWishes } from './choose';

const NOW = new Date('2026-12-31T06:00:00Z');
const WISHES: RoleWishes = {
  titles: [
    { family: 'sales', words: ['relationship', 'manager'], names: ['relationship manager'] },
  ],
  cities: ['Pune'],
  isOpenToRemote: false,
  levels: [2],
  years: 1,
};
let company: number;
const titleOf = new Map<number, string>();
const add = async (title: string, city: string | null = 'Pune', more = {}) => {
  const id = await addOpenRole({ companyId: company, title, city, postedAt: NOW, ...more });
  titleOf.set(id, title);
  return id;
};
const choose = async (most: number, wishes: Partial<RoleWishes> = {}) =>
  (await chooseRoleIds({ ...WISHES, ...wishes }, NOW, most))?.map((id) => titleOf.get(id));

beforeEach(async () => {
  await resetDatabase();
  company = await addCompany('Lantern Bank (fictional)');
});
afterAll(() => closeDb());

describe('which jobs are scored', () => {
  it('is every one while there are few', async () => {
    await add('Gardener');
    await add('Relationship Manager');
    expect(await choose(2)).toBeUndefined();
    expect(await choose(1)).toEqual(['Relationship Manager']);
  });

  it('is the nearest titles first, and one in five elsewhere', async () => {
    await add('Relationship Manager');
    await add('Personal Banker');
    await add('Sales Lead');
    await add('Area Sales Manager');
    await add('Software Engineer');
    await add('Relationship Manager ', 'Surat');
    await add('Sales Trainee', 'Surat');
    await add('A closed Relationship Manager', 'Pune', { isClosed: true });
    await readNewPostings();
    expect(await choose(5)).toEqual([
      'Relationship Manager',
      'Personal Banker',
      'Sales Lead',
      'Area Sales Manager',
      'Relationship Manager ',
    ]);
  });

  it('is no other profession, in health care', async () => {
    await add('Pharmacist');
    await add('Gardener');
    await add('Staff Nurse');
    await readNewPostings();
    const titles = [{ family: 'health', words: ['nurse'], names: ['nurse', 'staff nurse'] }];
    expect((await choose(2, { titles }))?.[0]).toBe('Staff Nurse');
    expect(await choose(1, { titles })).toEqual(['Staff Nurse']);
  });

  it('leaves for last what asks for far more years', async () => {
    const far = await add('Relationship Manager');
    await getPool().query('UPDATE roles SET description_text = $1 WHERE id = $2', [
      'At least 8 years of experience in sales.',
      far,
    ]);
    await add('Relationship Manager, NRI');
    await add('Gardener');
    await readNewPostings();
    expect(await choose(1)).toEqual(['Relationship Manager, NRI']);
  });

  it('knows a job by its words while nobody has read it, and one that names no city', async () => {
    await add('Relationship Manager', null);
    await add('Gardener');
    expect(await choose(1)).toEqual(['Relationship Manager']);
  });

  it('counts the places of every posting of a job, and remote for who wants it', async () => {
    const shown = await add('Relationship Manager', 'Surat');
    await add('Relationship Manager', 'Pune', { duplicateOf: shown });
    await add('Branch Relationship Manager', null, { isRemoteIndia: true });
    await add('Relationship Officer', 'Kochi');
    await readNewPostings();
    expect(await choose(2)).toContain('Relationship Manager');
    expect(await choose(1, { cities: [], isOpenToRemote: true })).toEqual([
      'Branch Relationship Manager',
    ]);
  });

  it('takes a title for words only, whatever is typed in it', async () => {
    await add('Manager (C++) 100%');
    await add('Gardener');
    const titles = [{ family: null, words: ["o'brien", 'c++', '(a|b)*'], names: ['c++ (x'] }];
    expect(await choose(1, { titles })).toEqual([]);
    expect(await choose(1, { titles: [{ family: null, words: ['c++'], names: [] }] })).toEqual([
      'Manager (C++) 100%',
    ]);
    expect(await choose(1, { titles: [] })).toEqual([]);
  });
});
