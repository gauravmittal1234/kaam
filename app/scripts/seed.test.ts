import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { getConfirmedProfile, getOwnPay, getPreferences } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { useTestPorts } from '@/test/ports';
import { getMatchReadiness, listMatches } from '@/modules/matching';
import { getPayoutBalance, listInsiders } from '@/modules/insiders';
import { SAMPLE_INSIDERS } from './sample-insiders';
import { SAMPLE_COMPANIES } from './sample-roles';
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
    const { rows: companies } = await getPool().query<{ name: string; board_token: string | null }>(
      'SELECT name, board_token FROM companies ORDER BY id',
    );
    // The hiring team's company, then the sample companies that have open roles.
    expect(companies.map((company) => company.name)).toEqual([
      SEED_COMPANY.name,
      ...SAMPLE_COMPANIES.map((company) => company.name),
    ]);
    for (const company of companies) {
      expect(company.name).toMatch(/\(fictional\)/);
      // No job board: nothing is ever fetched from the internet for a made-up company.
      expect(company.board_token).toBeNull();
    }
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
    expect(rows[0]).toEqual({ users: SEED_USERS.length, companies: 1 + SAMPLE_COMPANIES.length });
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

  it('gives the sample candidate fictional roles to look at, already matched', async () => {
    await seed();
    await seed();
    const pool = getPool();
    const { rows: roles } = await pool.query<{
      provider: string;
      apply_url: string;
      total: number;
    }>(`SELECT provider, apply_url, count(*) OVER ()::int AS total FROM roles`);
    expect(roles[0]?.total).toBe(SAMPLE_COMPANIES.flatMap((company) => company.roles).length);
    for (const role of roles) {
      expect(role.provider).toBe('manual');
      // Reserved for examples: the "apply" link of a made-up role leads nowhere real.
      expect(new URL(role.apply_url).hostname).toMatch(/\.example$/);
    }

    const { rows } = await pool.query<{ id: number }>('SELECT id FROM users WHERE email = $1', [
      SEED_PROFILE.email,
    ]);
    const userId = rows[0]!.id;
    expect((await getMatchReadiness(userId)).status).toBe('ready');
    const fits = await listMatches(userId, {});
    expect(fits.items.length).toBeGreaterThanOrEqual(5);
    expect(fits.counts.outside).toBeGreaterThanOrEqual(3);
    expect(fits.items[0]?.topReasons.length).toBeGreaterThan(0);
    // Sample data never calls the AI.
    const { rows: notes } = await pool.query(
      'SELECT id FROM role_matches WHERE ai_note IS NOT NULL',
    );
    expect(notes).toEqual([]);
  });

  it('has fictional insiders the sample candidate can find, at the sample companies', async () => {
    await seed();
    await seed();
    const { rows } = await getPool().query<{ id: number }>(
      'SELECT id FROM users WHERE email = $1',
      [SEED_PROFILE.email],
    );
    const { insiders } = await listInsiders(rows[0]!.id, {});
    expect(insiders.map((insider) => insider.firstName).sort()).toEqual(
      SAMPLE_INSIDERS.map((sample) => sample.profile.firstName).sort(),
    );
    for (const insider of insiders) expect(insider.companyName).toMatch(/\(fictional\)/);
    expect(insiders.some((insider) => insider.isAtYourCompany)).toBe(true);
    // No made-up earnings.
    const { rows: people } = await getPool().query<{ id: number }>(
      'SELECT user_id AS id FROM insider_profiles',
    );
    for (const { id } of people) expect((await getPayoutBalance(id)).lines).toEqual([]);
  });
});
