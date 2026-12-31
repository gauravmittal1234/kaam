import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { readNewPostings } from '@/modules/job-search/facts';
import { savePreferences, saveProfile } from '@/modules/profile';
import * as roles from '@/modules/roles';
import { resetDatabase } from '@/test/db';
import { addCompany } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { recomputeMatchesForUser } from './recompute';

/** With more open jobs than can be scored for each person. */

const WISHES = {
  roleTitles: ['Relationship Manager'],
  locations: ['Pune'],
  isOpenToRemote: false,
  industries: [],
  fundingStages: [],
  companySizes: [],
  noticePeriodDays: null,
  minimumPayInr: null,
  currentPayInr: null,
};
let asha: number;
const query = async <Row extends object>(text: string, values: unknown[] = []) =>
  (await getPool().query<Row>(text, values)).rows;
const current = async () =>
  (
    await query<{ title: string }>(
      `SELECT r.title FROM role_matches m JOIN roles r ON r.id = m.role_id
       WHERE m.user_id = $1 AND m.is_current ORDER BY r.id`,
      [asha],
    )
  ).map((row) => row.title);

beforeAll(async () => {
  await resetDatabase();
  asha = await createTestUser('asha');
  await saveProfile(asha, { fullName: 'Asha Sample', headline: 'Sales', skills: [] }, {});
  await savePreferences(asha, WISHES);
  const company = await addCompany('Lantern Bank (fictional)');
  await query(
    `WITH made AS (
       INSERT INTO roles (company_id, provider, external_id, title, india_fit, description_text,
         apply_url, posted_at, content_hash, first_seen_at, last_seen_at, updated_at)
       SELECT $1, 'greenhouse', 'n' || n,
         CASE WHEN n <= 2 THEN 'Relationship Manager ' || n ELSE 'Gardener' END, 'india', 'Work.',
         'https://jobs.example.test/' || n, now(), repeat('0', 64), now(), now(),
         now() - interval '1 day'
       FROM generate_series(1, 1600) n RETURNING id)
     INSERT INTO role_locations (role_id, name, india_city, is_india, position)
     SELECT id, 'Pune', 'Pune', true, 0 FROM made`,
    [company],
  );
  await query("UPDATE companies SET updated_at = now() - interval '1 day'");
  await readNewPostings();
  // As a live database does by itself. Without it the tables may still count as empty, from the
  // test before, and every query here takes a second.
  await query('ANALYZE');
});
afterAll(() => closeDb());

describe('matching with many jobs', () => {
  it('scores what could fit, and later only what is new or changed', async () => {
    const read = vi.spyOn(roles, 'listSharedRolesById');
    const scored = () => read.mock.calls.flatMap(([ids]) => ids).length;
    const run = async () => {
      read.mockClear();
      const { considered } = await recomputeMatchesForUser(asha, { explain: false });
      return { considered, scored: scored() };
    };
    const settle = async () => {
      await query("UPDATE roles SET updated_at = now() - interval '1 day'");
      await query("UPDATE role_locations SET updated_at = now() - interval '1 day'");
    };
    await settle();
    expect(await run()).toEqual({ considered: 2, scored: 2 });
    expect(await current()).toEqual(['Relationship Manager 1', 'Relationship Manager 2']);
    expect(await run()).toEqual({ considered: 2, scored: 0 });
    expect(await current()).toHaveLength(2);

    await query("UPDATE roles SET updated_at = now() WHERE external_id = 'n1'");
    expect(await run()).toEqual({ considered: 2, scored: 1 });

    await query(
      "UPDATE role_locations SET updated_at = now() WHERE role_id = (SELECT id FROM roles WHERE external_id = 'n2')",
    );
    expect((await run()).scored).toBe(2);

    // Other rules than the last time, or a week since every job was scored.
    await query('UPDATE candidate_match_summaries SET scored_by = $1', ['0'.repeat(64)]);
    expect((await run()).scored).toBe(2);
    await settle();
    expect((await run()).scored).toBe(0);
    await query("UPDATE candidate_match_summaries SET all_scored_at = now() - interval '8 days'");
    expect((await run()).scored).toBe(2);

    // Something else about the person: everything is scored again.
    await savePreferences(asha, { ...WISHES, locations: ['Surat'] });
    expect(await run()).toEqual({ considered: 2, scored: 2 });

    await query("UPDATE roles SET closed_at = now() WHERE external_id = 'n1'");
    expect(await run()).toEqual({ considered: 1, scored: 0 });
    expect(await current()).toEqual(['Relationship Manager 2']);
  });
});
