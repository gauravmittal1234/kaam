import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { closeDb, getPool } from '@/lib/db';
import { enqueue } from '@/lib/jobs/queue';
import { registeredHandlers, runOnce } from '@/lib/jobs/worker';
import { getLogger } from '@/lib/logger';
import { upsertBoardCompany } from '@/modules/companies';
import { savePreferences, saveProfile } from '@/modules/profile';
import { importManualRoles, ROLES_CHANGED_JOB } from '@/modules/roles';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  EXPLAIN_USER_JOB,
  getMatchForRole,
  listMatches,
  RECOMPUTE_USER_JOB,
  requestMatchRecompute,
} from './index';
import './jobs';

const pool = getPool();
let llm: FakeLlm;
let asha: number;
let ravi: number;

async function ready(userId: number) {
  await saveProfile(userId, { fullName: 'Asha Sample', skills: [{ name: 'SQL' }] }, {});
  await savePreferences(userId, {
    roleTitles: ['Product Manager'],
    locations: ['Bengaluru'],
    isOpenToRemote: false,
    industries: [],
    fundingStages: [],
    companySizes: [],
    noticePeriodDays: null,
    minimumPayInr: 3_000_000,
    currentPayInr: null,
  });
}

async function drain(at = new Date(Date.now() + 1000)): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    const outcome = await runOnce({
      workerId: 'test',
      handlers: registeredHandlers(),
      logger: getLogger(),
      now: at,
    });
    if (outcome === 'idle') return;
  }
  throw new Error('Jobs never ran dry.');
}
const queued = async (kind: string) =>
  (
    await pool.query<{ payload: Record<string, unknown> }>(
      `SELECT payload FROM jobs WHERE kind = $1 AND status = 'queued' ORDER BY id`,
      [kind],
    )
  ).rows.map((row) => row.payload);

beforeEach(async () => {
  await resetDatabase();
  ({ llm } = useTestPorts());
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  const { id } = await upsertBoardCompany({
    name: 'Lantern Labs (fictional)',
    websiteDomain: null,
    industry: null,
    fundingStage: null,
    sizeBand: null,
    hqLocation: null,
    hasIndiaPresence: null,
    board: { provider: 'lever', token: 'lanternlabs' },
    sources: { board: { text: 'Public board' } },
  });
  await importManualRoles(id, [fakeFeedRole()]);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('matching jobs', () => {
  it('a requested recompute runs in the background, once however often it is asked for', async () => {
    await ready(asha);
    await pool.query('DELETE FROM jobs');
    await requestMatchRecompute(asha);
    await requestMatchRecompute(asha);
    expect(await queued(RECOMPUTE_USER_JOB)).toEqual([{ userId: asha }]);
    expect((await listMatches(asha, {})).items).toEqual([]);
    await drain();
    expect((await listMatches(asha, {})).items.map((item) => item.title)).toEqual([
      'Product Manager',
    ]);
  });

  it('when roles change, every candidate with a confirmed profile is recomputed', async () => {
    await ready(asha);
    await pool.query('DELETE FROM jobs');
    await enqueue(ROLES_CHANGED_JOB, {});
    await drain();
    expect((await listMatches(asha, {})).items).toHaveLength(1);
    // Ravi has no profile: nothing is worked out or stored for him.
    const { rows } = await pool.query('SELECT user_id FROM role_matches WHERE user_id = $1', [
      ravi,
    ]);
    expect(rows).toEqual([]);
  });

  describe('the AI notes', () => {
    const NOTE = { note: 'A note.', adjustment: 0 };
    const waiting = async () =>
      (
        await pool.query<{ run_at: Date }>(
          `SELECT run_at FROM jobs WHERE kind = $1 AND status = 'queued'`,
          [EXPLAIN_USER_JOB],
        )
      ).rows.map((row) => row.run_at.getTime());
    const save = async (headline: string) => {
      await saveProfile(asha, { fullName: 'Asha Sample', headline, skills: [{ name: 'SQL' }] }, {});
      await requestMatchRecompute(asha);
    };
    const noteOf = async () => {
      const [item] = (await listMatches(asha, {})).items;
      return (await getMatchForRole(asha, item!.roleId))?.aiNote;
    };

    it('come at once with the first matches', async () => {
      await ready(asha);
      await pool.query('DELETE FROM jobs');
      llm.script(NOTE);
      await requestMatchRecompute(asha);
      await drain();
      expect(await noteOf()).toBe('A note.');
      expect(await waiting()).toEqual([]);
    });

    it('wait a few minutes after a later save, so that quick edits share one run', async () => {
      await ready(asha);
      await pool.query('DELETE FROM jobs');
      llm.script(NOTE);
      await requestMatchRecompute(asha);
      await drain();

      const started = Date.now();
      for (const headline of ['One', 'Two', 'Three']) {
        await save(headline);
        await drain();
        // The matches are there right away, without a note.
        expect(await noteOf()).toBeNull();
      }
      expect(llm.requests).toHaveLength(1);
      const [runAt, ...others] = await waiting();
      expect(others).toEqual([]);
      expect(runAt! - started).toBeGreaterThan(2 * 60_000);
      expect(runAt! - started).toBeLessThan(10 * 60_000);

      llm.script({ note: 'About Three.', adjustment: 0 });
      await drain(new Date(runAt! + 1000));
      expect(llm.requests).toHaveLength(2);
      expect(JSON.stringify(llm.requests[1])).toContain('Headline: Three');
      expect(await noteOf()).toBe('About Three.');
    });

    it('are not queued when no match lacks one', async () => {
      await ready(asha);
      await pool.query('DELETE FROM jobs');
      llm.script(NOTE);
      await requestMatchRecompute(asha);
      await drain();
      await requestMatchRecompute(asha);
      await drain();
      expect(await waiting()).toEqual([]);
    });
  });

  it('refuses a payload that is not a user id', async () => {
    await enqueue(RECOMPUTE_USER_JOB, { userId: '7 OR 1=1' }, { maxAttempts: 1 });
    await drain();
    const { rows } = await pool.query<{ status: string }>('SELECT status FROM jobs');
    expect(rows[0]?.status).toBe('dead');
  });
});
