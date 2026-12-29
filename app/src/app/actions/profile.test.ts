import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { closeDb } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import {
  draftToInput,
  getConfirmedProfile,
  getOnboardingState,
  getOwnPay,
  getPreferences,
  getVoiceIntro,
  saveVoiceIntro,
  submitResumeText,
} from '@/modules/profile';
import { parseResumeFile } from '@/modules/profile/resume';
import { resetPorts } from '@/ports/registry';
import { fakeAudio } from '@/test/audio';
import { resetDatabase } from '@/test/db';
import { FICTIONAL_AI_RESUME, FICTIONAL_RESUME_TEXT } from '@/test/fixtures/resume';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';

/** Stand-ins for the request-bound pieces; the cookie path is covered in the browser tests. */
let signedIn: Pick<User, 'id' | 'kind'> | null = null;
vi.mock('@/lib/auth', () => ({
  requireRole: async (kind: string) => {
    if (!signedIn) throw errors.unauthenticated();
    if (signedIn.kind !== kind) throw errors.forbidden();
    return signedIn;
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

const actions = await import('./profile');

const PREFERENCES = {
  roleTitles: ['Product Manager'],
  locations: ['Pune'],
  isOpenToRemote: false,
  industries: [],
  fundingStages: [],
  companySizes: [],
  noticePeriodDays: null,
  minimumPayInr: 3_000_000,
  currentPayInr: null,
};

let llm: FakeLlm;
let asha: number;
let ravi: number;

beforeEach(async () => {
  await resetDatabase();
  ({ llm } = useTestPorts());
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  signedIn = { id: asha, kind: 'candidate' };
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

async function ashaDraft() {
  const { resumeFileId } = await submitResumeText(asha, FICTIONAL_RESUME_TEXT);
  llm.script(FICTIONAL_AI_RESUME);
  await parseResumeFile(resumeFileId);
  const state = await getOnboardingState(asha);
  if (state.stage !== 'review') throw new Error(state.stage);
  return { resumeFileId, input: draftToInput(state.draft) };
}

describe('profile actions', () => {
  it('refuse everyone who is not a signed-in candidate, and change nothing', async () => {
    for (const who of [null, { id: await createTestUser('meera', 'hiring'), kind: 'hiring' }]) {
      signedIn = who as typeof signedIn;
      const results = await Promise.all([
        actions.submitResumeTextAction(FICTIONAL_RESUME_TEXT),
        actions.discardResumeAction(),
        actions.saveProfileAction({ fullName: 'X' }, null),
        actions.saveCheckProgressAction(1, { answers: {}, input: { fullName: 'X' } }),
        actions.savePreferencesAction(PREFERENCES),
        actions.deleteVoiceIntroAction(),
      ]);
      expect(results.every((result) => !result.ok)).toBe(true);
    }
    expect(await getOnboardingState(asha)).toMatchObject({ stage: 'start' });
  });

  it('confirm the caller’s own draft and say where to go next', async () => {
    const { resumeFileId, input } = await ashaDraft();
    expect(await actions.saveProfileAction(input, resumeFileId)).toEqual({
      ok: true,
      next: '/preferences',
    });
    expect((await getConfirmedProfile(asha))?.fullName).toBe('Asha Sample');
    expect(await actions.savePreferencesAction(PREFERENCES)).toEqual({ ok: true });
    expect(await actions.saveProfileAction({ ...input, headline: 'PM' }, null)).toEqual({
      ok: true,
      next: '/profile',
    });
  });

  it('cannot confirm another candidate’s resume', async () => {
    const { resumeFileId, input } = await ashaDraft();
    signedIn = { id: ravi, kind: 'candidate' };
    const result = await actions.saveProfileAction(input, resumeFileId);
    expect(result.ok).toBe(false);
    expect(await getConfirmedProfile(ravi)).toBeNull();
    expect(await getConfirmedProfile(asha)).toBeNull();
    // Asha's draft is untouched.
    expect((await getOnboardingState(asha)).stage).toBe('review');
  });

  it('only ever touch the caller’s own records', async () => {
    await ashaDraft();
    await saveVoiceIntro(asha, {
      bytes: fakeAudio('webm'),
      contentType: 'audio/webm',
      durationSeconds: 30,
    });
    signedIn = { id: ravi, kind: 'candidate' };
    expect(await actions.discardResumeAction()).toEqual({ ok: true });
    expect(await actions.deleteVoiceIntroAction()).toEqual({ ok: true });
    expect(await actions.savePreferencesAction(PREFERENCES)).toEqual({ ok: true });
    expect((await getOnboardingState(asha)).stage).toBe('review');
    expect(await getVoiceIntro(asha)).not.toBeNull();
    expect((await getPreferences(asha)).isSaved).toBe(false);
    expect((await getOwnPay(asha)).minimumPayInr).toBeNull();
    expect((await getOwnPay(ravi)).minimumPayInr).toBe(3_000_000);
  });

  it('answer bad input with a plain message instead of throwing', async () => {
    expect(await actions.submitResumeTextAction({ not: 'text' })).toMatchObject({ ok: false });
    expect(await actions.saveProfileAction({ fullName: '' }, 'abc')).toEqual({
      ok: false,
      error: 'Your name is needed.',
    });
    const bad = await actions.savePreferencesAction({ ...PREFERENCES, minimumPayInr: -5 });
    expect(bad.ok).toBe(false);
  });

  it('ask for matches to be worked out again after the profile or preferences change', async () => {
    const { getPool } = await import('@/lib/db');
    const queued = async () =>
      (
        await getPool().query<{ kind: string; payload: unknown }>(
          `SELECT kind, payload FROM jobs WHERE kind = 'matching.recompute_user' AND status = 'queued'`,
        )
      ).rows;
    await actions.saveProfileAction({ fullName: 'Asha Sample' }, null);
    expect(await queued()).toEqual([
      { kind: 'matching.recompute_user', payload: { userId: asha } },
    ]);
    await getPool().query(`DELETE FROM jobs`);
    await actions.savePreferencesAction(PREFERENCES);
    expect(await queued()).toEqual([
      { kind: 'matching.recompute_user', payload: { userId: asha } },
    ]);
    // A save that fails asks for nothing.
    await getPool().query(`DELETE FROM jobs`);
    await actions.savePreferencesAction({ ...PREFERENCES, minimumPayInr: -5 });
    expect(await queued()).toEqual([]);
  });
});
