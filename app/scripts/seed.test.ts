import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { getConfirmedProfile, getOwnPay, getPreferences } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { useTestPorts } from '@/test/ports';
import { SEED_COMPANY, SEED_PROFILE, SEED_USERS, seed } from './seed-data';

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('seed', () => {
  it('creates one fictional company and its users, on reserved test domains only', async () => {
    await seed();
    const { rows: companies } = await getPool().query('SELECT name FROM companies');
    expect(companies).toEqual([{ name: SEED_COMPANY.name }]);
    expect(SEED_COMPANY.name).toMatch(/fictional/i);
    const { rows: users } = await getPool().query<{
      email: string;
      kind: string;
      company_id: number | null;
    }>('SELECT email, kind, company_id FROM users ORDER BY email');
    expect(users).toHaveLength(SEED_USERS.length);
    for (const user of users) {
      expect(user.email).toMatch(/\.(example|test)$/);
      expect(user.company_id === null).toBe(user.kind === 'candidate');
    }
  });

  it('can run twice without duplicating anything', async () => {
    await seed();
    await seed();
    const { rows } = await getPool().query<{ users: number; companies: number }>(
      'SELECT (SELECT count(*)::int FROM users) AS users, (SELECT count(*)::int FROM companies) AS companies',
    );
    expect(rows[0]).toEqual({ users: SEED_USERS.length, companies: 1 });
  });

  it('gives one fictional candidate a complete confirmed profile, preferences and private pay', async () => {
    await seed();
    await seed();
    const { rows } = await getPool().query<{ id: number }>(
      'SELECT id FROM users WHERE email = $1',
      [SEED_PROFILE.email],
    );
    const userId = rows[0]!.id;
    const profile = (await getConfirmedProfile(userId))!;
    expect(profile.fullName).toBe('Asha Sample');
    expect(profile.headline).toBeTruthy();
    expect(profile.summary).toBeTruthy();
    expect(profile.experience).toHaveLength(2);
    expect(profile.experience.every((entry) => entry.highlights.length > 0)).toBe(true);
    expect(profile.experience.map((entry) => entry.company).join(' ')).toMatch(/fictional/);
    expect(profile.education).toHaveLength(1);
    expect(profile.skills.length).toBeGreaterThanOrEqual(5);

    const preferences = await getPreferences(userId);
    expect(preferences.isSaved).toBe(true);
    expect(preferences.roleTitles.length).toBeGreaterThan(0);
    expect(preferences.locations.length).toBeGreaterThan(0);
    expect(preferences.industries.length).toBeGreaterThan(0);
    expect(preferences.fundingStages.length).toBeGreaterThan(0);
    expect(preferences.companySizes.length).toBeGreaterThan(0);
    expect(preferences.noticePeriodDays).not.toBeNull();
    expect((await getOwnPay(userId)).minimumPayInr).toBeGreaterThan(0);

    // The other candidate is left for trying onboarding by hand.
    const { rows: counts } = await getPool().query<{ profiles: number; jobs: number }>(
      'SELECT (SELECT count(*)::int FROM candidate_profiles) AS profiles, (SELECT count(*)::int FROM jobs) AS jobs',
    );
    expect(counts[0]).toEqual({ profiles: 1, jobs: 0 });
  });
});
