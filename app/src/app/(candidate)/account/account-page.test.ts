import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import fixtures from '../../../../e2e/fixtures/llm.json';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { closeDb, getPool } from '@/lib/db';
import { FARAH, PRIYA, sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { getPorts, resetPorts } from '@/ports/registry';
import { prepareJob, saveAnswersForm, saveSite } from '@/modules/apply';
import { addJob } from '@/modules/reach';
import { makeCopy } from './download/copy';
import { loadHolds } from './holds';

let world: OutreachWorld;
const person = async (id: number) => {
  const { rows } = await getPool().query<{ email: string; created_at: Date }>(
    'SELECT email, created_at FROM users WHERE id = $1',
    [id],
  );
  const row = rows[0]!;
  return { id, email: row.email, displayName: 'Asha', createdAt: row.created_at };
};

beforeEach(async () => {
  world = await setUpOutreachWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a copy of your own data', () => {
  it('has the person’s own words and pay, and nobody else’s address', async () => {
    await sendPitch(world);
    const copy = await makeCopy(await person(world.asha));
    expect(copy.payOnlyYouSee).toEqual({ minimumPayInr: 4_200_000, currentPayInr: 3_600_000 });
    expect(copy.profile?.experience.length).toBeGreaterThan(0);
    expect(copy.pitches).toHaveLength(1);
    expect(copy.pitches[0]?.email?.body).toBeTruthy();
    const file = JSON.stringify(copy);
    for (const address of [PRIYA, FARAH]) expect(file).not.toContain(address);
    // The keys our tables are joined by are nobody's business.
    expect(file).not.toMatch(/"(userId|id|companyId|roleId|resumeFileId)":/);
  });

  it('of another person has none of it', async () => {
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO users (email, kind) VALUES ('ben@candidates.example', 'candidate') RETURNING id`,
    );
    const copy = await makeCopy(await person(rows[0]!.id));
    expect(copy).toMatchObject({ profile: null, preferences: null, pitches: [], interviews: [] });
  });
});

describe('what is ready to apply with', () => {
  it('is in the copy by the name of the job, and counted on the account page', async () => {
    await saveAnswersForm(world.asha, {
      noticePeriodDays: 30,
      currentPayInr: 3_600_000,
      expectedPayInr: 4_800_000,
      workPermission: 'Indian citizen',
      relocation: 'Yes, to Pune',
    });
    await saveSite(world.asha, { site: 'naukri', profileUrl: '' });
    (getPorts().llm as FakeLlm).answer('apply.ready', () => fixtures['apply.ready']);
    const { roleId } = await addJob(world.asha, {
      title: 'Growth Manager',
      company: 'Paperboat Money',
      description: 'Own growth for a money app, from the first visit to the first transfer.',
      link: 'https://careers.paperboat.example/jobs/12',
    });
    await prepareJob(world.asha, roleId);
    const copy = await makeCopy(await person(world.asha));
    expect(copy.expectedPayOnForms).toBe(4_800_000);
    expect(copy.applying.jobSites).toEqual([{ site: 'naukri', profileUrl: null }]);
    expect(copy.applying.answersKeptForForms).toEqual({
      workPermission: 'Indian citizen',
      relocation: 'Yes, to Pune',
    });
    expect(copy.applying.readyApplications).toMatchObject([
      { job: 'Growth Manager', company: 'Paperboat Money', resume: { fullName: 'Asha Sample' } },
    ]);
    expect(JSON.stringify(copy)).not.toMatch(/"(userId|id|companyId|roleId|resumeFileId)":/);
    const held = await loadHolds(world.asha);
    expect(held.find(({ title }) => title === 'Ready to apply')?.count).toBe(
      '1 resume, 1 job site',
    );
  });
});

describe('what Rolish holds', () => {
  it('counts what is there and says who can read it', async () => {
    const before = await loadHolds(world.asha);
    const row = (held: typeof before, title: string) => held.find((one) => one.title === title);
    expect(row(before, 'Pitches')).toMatchObject({ count: '1 draft', reads: 'sent' });
    expect(row(before, 'What you want, and your pay')).toMatchObject({ reads: 'you' });
    expect(row(before, 'Interview notes')?.count).toBeNull();
    await sendPitch(world);
    expect(row(await loadHolds(world.asha), 'Pitches')?.count).toBe('1 sent');
  });
});
