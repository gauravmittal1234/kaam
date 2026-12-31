import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import * as sharedSchema from '@/lib/db/schema';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import * as profileModule from './index';
import { getPreferences, savePreferences } from './preferences';
import { compareWithOwnMinimum, getOwnPay, hasOwnMinimum } from './private-pay';
import { getConfirmedProfile, saveProfile } from './profile';
import type { PreferencesInput } from './types';

const pool = getPool();
let userId: number;

const DISTINCTIVE_MINIMUM = 3_141_592;
const valid: PreferencesInput = {
  roleTitles: ['Product Manager', 'Senior Product Manager'],
  locations: ['Bengaluru', 'Pune'],
  isOpenToRemote: true,
  industries: ['Fintech', 'Software and SaaS'],
  fundingStages: ['Series A', 'Series B'],
  companySizes: ['51-200'],
  engagements: ['contract', 'full_time'],
  noticePeriodDays: 60,
  minimumPayInr: DISTINCTIVE_MINIMUM,
  currentPayInr: 2_718_281,
};

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  userId = await createTestUser('asha');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('preferences', () => {
  it('are empty and unsaved to begin with', async () => {
    expect(await getPreferences(userId)).toEqual({
      roleTitles: [],
      locations: [],
      isOpenToRemote: false,
      industries: [],
      fundingStages: [],
      companySizes: [],
      engagements: [],
      noticePeriodDays: null,
      isSaved: false,
    });
    expect(await getOwnPay(userId)).toEqual({ minimumPayInr: null, currentPayInr: null });
  });

  it('are saved and read back in the order given, with pay read separately', async () => {
    const saved = await savePreferences(userId, valid);
    expect(saved).toEqual({
      roleTitles: ['Product Manager', 'Senior Product Manager'],
      locations: ['Bengaluru', 'Pune'],
      isOpenToRemote: true,
      industries: ['Fintech', 'Software and SaaS'],
      fundingStages: ['Series A', 'Series B'],
      companySizes: ['51-200'],
      engagements: ['contract', 'full_time'],
      noticePeriodDays: 60,
      isSaved: true,
    });
    expect(await getPreferences(userId)).toEqual(saved);
    expect(await getOwnPay(userId)).toEqual({
      minimumPayInr: DISTINCTIVE_MINIMUM,
      currentPayInr: 2_718_281,
    });
  });

  it('take part time, internships and a long notice', async () => {
    const change = {
      engagements: ['internship' as const, 'part_time' as const],
      noticePeriodDays: 180,
    };
    expect(await savePreferences(userId, { ...valid, ...change })).toMatchObject(change);
  });

  it('replace the earlier choices when saved again', async () => {
    await savePreferences(userId, valid);
    await savePreferences(userId, {
      ...valid,
      roleTitles: ['Group Product Manager', 'group product manager'],
      locations: [],
      industries: [],
      noticePeriodDays: null,
      currentPayInr: null,
      minimumPayInr: 4_000_000,
    });
    expect(await getPreferences(userId)).toMatchObject({
      roleTitles: ['Group Product Manager'],
      locations: [],
      industries: [],
      noticePeriodDays: null,
    });
    expect(await getOwnPay(userId)).toEqual({ minimumPayInr: 4_000_000, currentPayInr: null });
    const rows = await pool.query(
      `SELECT count(*)::int AS n FROM candidate_preferences UNION ALL SELECT count(*)::int FROM candidate_private_pay`,
    );
    expect(rows.rows).toEqual([{ n: 1 }, { n: 1 }]);
  });

  it.each([
    [{ roleTitles: [] }, 'Add at least one role you want.'],
    [{ locations: [], isOpenToRemote: false }, 'Add a city, or choose remote.'],
    [{ minimumPayInr: -5 }, 'Minimum pay cannot be negative.'],
    [{ fundingStages: ['Series Z'] }, undefined],
    [{ engagements: ['gig'] }, undefined],
    [{ roleTitles: Array.from({ length: 11 }, (_, i) => `Role ${i}`) }, 'Roles: at most 10.'],
  ])('refuses %j', async (change, message) => {
    const attempt = savePreferences(userId, { ...valid, ...change } as PreferencesInput);
    await expect(attempt).rejects.toMatchObject({
      code: 'validation',
      ...(message ? { message } : {}),
    });
    expect((await getPreferences(userId)).isSaved).toBe(false);
    expect(await getOwnPay(userId)).toEqual({ minimumPayInr: null, currentPayInr: null });
  });

  it('can be saved without the least pay: nothing is made up in its place', async () => {
    await savePreferences(userId, { ...valid, minimumPayInr: null, currentPayInr: null });
    expect((await getPreferences(userId)).isSaved).toBe(true);
    expect(await getOwnPay(userId)).toEqual({ minimumPayInr: null, currentPayInr: null });
    expect(await hasOwnMinimum(userId)).toBe(false);
    expect(await compareWithOwnMinimum(userId, 3_000_000)).toBeNull();
    // Added later, and taken away again.
    await savePreferences(userId, valid);
    expect(await hasOwnMinimum(userId)).toBe(true);
    await savePreferences(userId, { ...valid, minimumPayInr: null });
    expect(await hasOwnMinimum(userId)).toBe(false);
  });

  it('belong to one person: another candidate sees nothing of them', async () => {
    await savePreferences(userId, valid);
    const other = await createTestUser('ravi');
    expect((await getPreferences(other)).isSaved).toBe(false);
    expect(await getOwnPay(other)).toEqual({ minimumPayInr: null, currentPayInr: null });
  });
});

describe('minimum pay stays private', () => {
  it('never appears in the profile or the preferences that other parts of the app read', async () => {
    await saveProfile(userId, { fullName: 'Asha Sample', skills: [{ name: 'SQL' }] }, {});
    await savePreferences(userId, valid);
    const shared = JSON.stringify([
      await getConfirmedProfile(userId),
      await getPreferences(userId),
    ]);
    expect(shared).not.toContain(String(DISTINCTIVE_MINIMUM));
    expect(shared).not.toContain('2718281');
    expect(shared).not.toMatch(/pay/i);
  });

  it('has no table object in the shared schema or the module\u2019s public exports', () => {
    const tables = (exportsOf: Record<string, unknown>) =>
      Object.values(exportsOf)
        .filter((value) => is(value, PgTable))
        .map((table) => getTableName(table as PgTable));
    expect(tables(sharedSchema)).toContain('candidate_preferences');
    expect(tables(sharedSchema)).not.toContain('candidate_private_pay');
    expect(tables(profileModule)).toEqual([]);
  });

  it('is touched by one file only, and never mentioned by hiring-side code', () => {
    const root = path.resolve(process.cwd(), 'src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name)) files.push(full);
      }
    };
    walk(root);
    const relative = (file: string) => path.relative(root, file).split(path.sep).join('/');
    const isTest = (file: string) => /\.test\.tsx?$/.test(file) || file.startsWith('test/');

    // 1. Only private-pay.ts names the table.
    const namesTable = files
      .filter((file) =>
        /candidate_private_pay|candidatePrivatePay/.test(readFileSync(file, 'utf8')),
      )
      .map(relative)
      .filter((file) => !isTest(file));
    expect(namesTable).toEqual(['modules/profile/private-pay.ts']);

    // 2. Only the profile module and the candidate's own screens mention pay figures at all.
    const allowed = (file: string) =>
      isTest(file) ||
      file.startsWith('modules/profile/') ||
      file.startsWith('app/(candidate)/') ||
      file === 'app/actions/profile.ts' ||
      // Matching compares the candidate's own minimum with a posting's stated pay, to
      // rank their own matches. These two files read it and pass it to the comparison;
      // matching/recompute.test.ts pins that the figure is never stored with a match.
      file === 'modules/matching/recompute.ts' ||
      file === 'modules/matching/score.ts' ||
      // The side panel gives a person their own figures to copy into a form, only when they
      // press for them. panel/panel.test.ts pins that no other answer carries them.
      file === 'modules/panel/answers.ts' ||
      // The answers for application forms: current pay is theirs to give out. The least they
      // accept is not among them. apply/apply.test.ts pins that.
      file === 'modules/apply/answers.ts' ||
      // Where they write that answer: their own form, for them alone.
      file === 'modules/apply/components/AnswersEditor.tsx' ||
      // The market page sets the candidate's own pay beside what postings state, for them alone.
      // market/market.test.ts pins that neither figure is in the page's address.
      file.startsWith('modules/market/');
    const mentionsPay = files
      .filter((file) =>
        /minimumPay|currentPay|minimum_pay|current_pay|getOwnPay|private-pay/.test(
          readFileSync(file, 'utf8'),
        ),
      )
      .map(relative)
      .filter((file) => !allowed(file));
    expect(mentionsPay).toEqual([]);
  });
});
