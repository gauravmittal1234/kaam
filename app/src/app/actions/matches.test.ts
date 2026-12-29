import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFeedRole } from '@/adapters/fakes/fake-job-feed';
import { closeDb, getPool } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { upsertSampleCompany } from '@/modules/companies';
import { getMatchForRole, recomputeMatchesForUser } from '@/modules/matching';
import { savePreferences, saveProfile } from '@/modules/profile';
import { importManualRoles } from '@/modules/roles';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';

let signedIn: Pick<User, 'id' | 'kind'> | null = null;
vi.mock('@/lib/auth', () => ({
  requireRole: async (kind: string) => {
    if (!signedIn) throw errors.unauthenticated();
    if (signedIn.kind !== kind) throw errors.forbidden();
    return signedIn;
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

const actions = await import('./matches');

let asha: number;
let ravi: number;
let roleId: number;

async function ready(userId: number) {
  await saveProfile(userId, { fullName: 'Sample Person', skills: [{ name: 'SQL' }] }, {});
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
  await recomputeMatchesForUser(userId, { explain: false });
}

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  const { id } = await upsertSampleCompany({
    name: 'Quillstack (fictional)',
    websiteDomain: null,
    industry: null,
    fundingStage: null,
    sizeBand: null,
    hqLocation: null,
    hasIndiaPresence: null,
    sources: {},
  });
  await importManualRoles(id, [fakeFeedRole()]);
  const { rows } = await getPool().query<{ id: number }>('SELECT id FROM roles');
  roleId = rows[0]!.id;
  signedIn = { id: asha, kind: 'candidate' };
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('setMatchStateAction', () => {
  it('saves, dismisses and puts back the caller’s own match', async () => {
    await ready(asha);
    expect(await actions.setMatchStateAction(roleId, 'saved')).toEqual({
      ok: true,
      previous: 'new',
    });
    expect(await actions.setMatchStateAction(roleId, 'dismissed')).toEqual({
      ok: true,
      previous: 'saved',
    });
    expect(await actions.setMatchStateAction(roleId, 'saved')).toEqual({
      ok: true,
      previous: 'dismissed',
    });
    expect((await getMatchForRole(asha, roleId))?.state).toBe('saved');
  });

  it('refuses someone who is signed out, and a hiring user', async () => {
    await ready(asha);
    signedIn = null;
    expect(await actions.setMatchStateAction(roleId, 'saved')).toEqual({
      ok: false,
      error: 'Sign in to continue.',
    });
    const hiring = await createTestUser('hira', 'hiring');
    signedIn = { id: hiring, kind: 'hiring' };
    expect(await actions.setMatchStateAction(roleId, 'saved')).toEqual({
      ok: false,
      error: 'You do not have access to this.',
    });
    expect((await getMatchForRole(asha, roleId))?.state).toBe('new');
  });

  it('never touches another candidate’s match', async () => {
    await ready(asha);
    await ready(ravi);
    signedIn = { id: ravi, kind: 'candidate' };
    expect(await actions.setMatchStateAction(roleId, 'dismissed')).toMatchObject({ ok: true });
    expect((await getMatchForRole(asha, roleId))?.state).toBe('new');
    expect((await getMatchForRole(ravi, roleId))?.state).toBe('dismissed');
  });

  it('says not found for a role the caller has no match for, even when someone else does', async () => {
    await ready(asha);
    signedIn = { id: ravi, kind: 'candidate' };
    expect(await actions.setMatchStateAction(roleId, 'saved')).toEqual({
      ok: false,
      error: 'That role is not in your matches.',
    });
    expect((await getMatchForRole(asha, roleId))?.state).toBe('new');
  });

  it('answers bad input with a plain message', async () => {
    await ready(asha);
    for (const [id, state] of [
      ['1; DROP TABLE roles', 'saved'],
      [-1, 'saved'],
      [1.5, 'saved'],
      [null, 'saved'],
      [roleId, 'starred'],
      [roleId, { $ne: null }],
    ] as const) {
      const result = await actions.setMatchStateAction(id, state);
      expect(result.ok).toBe(false);
    }
    expect((await getMatchForRole(asha, roleId))?.state).toBe('new');
  });
});

describe('findJobsAction', () => {
  const found = async (typed: unknown) => {
    const result = await actions.findJobsAction(typed);
    if (!result.ok) throw new Error(result.error);
    return result.found.map(({ href, label, hint }) => ({ href, label, hint }));
  };

  it('finds the caller’s own open jobs by any word of the title or the company', async () => {
    await ready(asha);
    const [job] = await found('quill');
    expect(job).toMatchObject({ href: `/matches/${roleId}`, hint: 'Quillstack (fictional)' });
    expect(await found(`${job!.label.split(' ').at(-1)} quill`)).toEqual([job]);
    expect(await found('q')).toEqual([]);
    expect(await found('%%')).toEqual([]);
  });

  it('puts their own application first, once, with how far it has got', async () => {
    await ready(asha);
    const [job] = await found('quill');
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO pitches (user_id, role_id, company_id)
       SELECT $1, id, company_id FROM roles WHERE id = $2 RETURNING id`,
      [asha, roleId],
    );
    const pitchId = rows[0]!.id;
    const mine = await actions.findJobsAction('quill');
    if (!mine.ok) throw new Error(mine.error);
    expect(mine.found).toEqual([
      {
        href: `/tracker/${pitchId}`,
        label: `${job!.label} · Quillstack (fictional)`,
        hint: 'Your pitch, not sent yet',
        icon: 'send',
        isFirst: true,
      },
    ]);
    signedIn = { id: ravi, kind: 'candidate' };
    expect(await found('quill')).toEqual([]);
  });

  it('shows nothing of another person’s jobs, of one put aside, or of a closed one', async () => {
    await ready(asha);
    signedIn = { id: ravi, kind: 'candidate' };
    expect(await found('quill')).toEqual([]);
    signedIn = { id: asha, kind: 'candidate' };
    await actions.setMatchStateAction(roleId, 'dismissed');
    expect(await found('quill')).toEqual([]);
    await actions.setMatchStateAction(roleId, 'new');
    expect(await found('quill')).toHaveLength(1);
    await getPool().query('UPDATE roles SET closed_at = now()');
    expect(await found('quill')).toEqual([]);
  });

  it('is for candidates only, and refuses what is not text', async () => {
    signedIn = { id: asha, kind: 'hiring' };
    expect((await actions.findJobsAction('quill')).ok).toBe(false);
    signedIn = { id: asha, kind: 'candidate' };
    expect((await actions.findJobsAction({ a: 1 })).ok).toBe(false);
  });
});
