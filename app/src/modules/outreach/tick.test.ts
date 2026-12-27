import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { runTick } from './index';

let world: OutreachWorld;
const NOW = new Date('2026-12-26T06:00:00Z');
const MINUTE = 60_000;
afterEach(() => resetPorts());
afterAll(() => closeDb());

/** Many sent, open pitches: one made-up candidate each, all for the world's role. */
async function manyOpenPitches(count: number): Promise<number[]> {
  const { rows } = await getPool().query<{ pitch_id: number }>(
    `WITH people AS (
       INSERT INTO users (email, kind)
       SELECT 'bulk' || n || '@example.test', 'candidate' FROM generate_series(1, $1) AS n
       RETURNING id
     ), made AS (
       INSERT INTO pitches (user_id, role_id, company_id, status, stage, approved_at, approved_hash, sent_at)
       SELECT id, $2, $3, 'approved', 'done', $4, repeat('a', 64), $4 FROM people
       RETURNING id, user_id
     )
     INSERT INTO pitch_outreach (pitch_id, user_id, stage, page_token, page_published_at,
       page_candidate_name, page_role_title, page_company_name, page_case_study_body)
     SELECT id, user_id, 'sent', 'token-' || lpad(id::text, 40, '0'), $4, 'Sample Person', 'Role', 'Company', 'Text'
     FROM made
     RETURNING pitch_id`,
    [count, world.roleId, world.companyId, new Date(NOW.getTime() - 60 * MINUTE)],
  );
  return rows.map((row) => row.pitch_id);
}

const queuedChecks = async () =>
  (
    await getPool().query<{ pitch_id: number }>(
      `SELECT (payload->>'pitchId')::int AS pitch_id FROM jobs WHERE kind = 'outreach.check_replies'`,
    )
  ).rows.map((row) => row.pitch_id);

describe('the recurring look for replies', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    await getPool().query('DELETE FROM jobs');
  });

  it('reaches every open pitch when there are more than one tick can take', async () => {
    const pitches = await manyOpenPitches(450);
    const seen = new Set<number>();
    for (let round = 0; round < 3; round += 1) {
      const result = await runTick({ now: new Date(NOW.getTime() + round * 5 * MINUTE) });
      expect(result.checks).toBeLessThanOrEqual(200);
      for (const pitchId of await queuedChecks()) seen.add(pitchId);
      // As if the worker ran them all before the next tick.
      await getPool().query('DELETE FROM jobs');
    }
    expect(seen.size).toBe(450);
    expect(pitches.every((pitchId) => seen.has(pitchId))).toBe(true);
  });

  it('keeps to its limit whatever plan the database chooses', async () => {
    // Counts taken while the table is empty lead Postgres to the plan that broke the limit.
    await getPool().query('ANALYZE pitch_outreach');
    await manyOpenPitches(450);
    expect((await runTick({ now: NOW })).checks).toBe(200);
  });

  it('comes back to the pitch checked longest ago once all have been checked', async () => {
    const pitches = await manyOpenPitches(250);
    await runTick({ now: NOW });
    const first = new Set(await queuedChecks());
    await getPool().query('DELETE FROM jobs');
    await runTick({ now: new Date(NOW.getTime() + 5 * MINUTE) });
    const second = await queuedChecks();
    // The 50 not reached the first time come first, then the ones checked longest ago.
    const missed = pitches.filter((pitchId) => !first.has(pitchId));
    expect(missed).toHaveLength(50);
    expect(missed.every((pitchId) => second.includes(pitchId))).toBe(true);
    expect(second).toHaveLength(200);
  });
});
