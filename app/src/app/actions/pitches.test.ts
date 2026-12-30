import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { approvePitch, getPitch } from '@/modules/pitch';
import { resetPorts } from '@/ports/registry';
import { addCandidate, draftedPitch, S, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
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

const actions = await import('./pitches');
const { GET: getStatus } = await import('../api/pitches/[id]/status/route');

let world: PitchWorld;
let pitchId: number;
let ravi: number;

beforeEach(async () => {
  world = await setUpPitchWorld();
  pitchId = await draftedPitch(world);
  ravi = await addCandidate('ravi');
  signedIn = { id: world.asha, kind: 'candidate' };
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const mine = async () => (await getPitch(world.asha, pitchId))!;
const body = async () => (await mine()).documents!.email.body;
const person = {
  type: 'hiring_manager',
  fullName: 'Priya Example',
  email: 'priya@tidewater.example',
};

/** Every action that takes a pitch id, called with harmless arguments. */
const onPitch: [string, (id: unknown) => Promise<{ ok: boolean; error?: string }>][] = [
  ['retryPitchAction', (id) => actions.retryPitchAction(id)],
  [
    'savePitchDocumentAction',
    (id) => actions.savePitchDocumentAction(id, 'email', { title: 'x', body: 'y' }),
  ],
  ['restorePitchVersionAction', (id) => actions.restorePitchVersionAction(id, 'email', 1)],
  ['recheckPitchAction', (id) => actions.recheckPitchAction(id)],
  ['setPitchSizeAction', (id) => actions.setPitchSizeAction(id, 'small')],
  ['addPitchRecipientAction', (id) => actions.addPitchRecipientAction(id, person)],
  ['removePitchRecipientAction', (id) => actions.removePitchRecipientAction(id, 100)],
  ['setPitchVoiceIntroAction', (id) => actions.setPitchVoiceIntroAction(id, false)],
  ['pasteOwnDraftAction', (id) => actions.pasteOwnDraftAction(id, '{"email":{}}')],
  ['keepTheRestAction', (id) => actions.keepTheRestAction(id)],
  ['letRolishWriteAction', (id) => actions.letRolishWriteAction(id)],
  ['keepEarlierDraftAction', (id) => actions.keepEarlierDraftAction(id)],
];

describe('pitch actions', () => {
  it('start a pitch for a role in the caller’s matches, once', async () => {
    signedIn = { id: ravi, kind: 'candidate' };
    const first = await actions.startPitchAction(world.roleId);
    expect(first).toMatchObject({ ok: true, created: true });
    const again = await actions.startPitchAction(world.roleId);
    expect(again).toMatchObject({ ok: true, created: false });
    expect(first.ok && again.ok && first.pitchId === again.pitchId).toBe(true);
    expect(first.ok && first.pitchId).not.toBe(pitchId);
    expect(await actions.startPitchAction('7; DROP')).toMatchObject({ ok: false });
    expect(await actions.startPitchAction(999_999)).toEqual({
      ok: false,
      error: 'That role is not in your matches.',
    });
  });

  it('carry an edit, a size, a recipient and an approval through for the owner', async () => {
    const edited = (await body()).replace('20 minutes', '25 minutes');
    expect(
      await actions.savePitchDocumentAction(pitchId, 'email', { title: S.subject, body: edited }),
    ).toEqual({
      ok: true,
      changed: true,
    });
    expect(await actions.setPitchSizeAction(pitchId, 'mid')).toEqual({ ok: true });
    expect(await actions.addPitchRecipientAction(pitchId, person)).toEqual({
      ok: true,
      hasEmail: true,
    });
    await approvePitch(world.asha, pitchId);
    expect((await mine()).status).toBe('approved');
    expect(await actions.restorePitchVersionAction(pitchId, 'email', 1)).toEqual({
      ok: true,
      changed: true,
    });
    expect((await mine()).status).toBe('needs_review');
    expect(await actions.recheckPitchAction(pitchId)).toEqual({ ok: true });
    expect((await mine()).checkStatus).toBe('running');
  });

  it('give a plain message for bad input', async () => {
    expect(await actions.setPitchSizeAction(pitchId, 'enormous')).toEqual({
      ok: false,
      error: 'Choose one of the three sizes.',
    });
    expect(
      await actions.savePitchDocumentAction(pitchId, 'email', { title: '', body: 'x' }),
    ).toEqual({
      ok: false,
      error: 'The email needs a subject.',
    });
    expect(await actions.savePitchDocumentAction(pitchId, 'email', 'nonsense')).toMatchObject({
      ok: false,
    });
    expect(
      await actions.addPitchRecipientAction(pitchId, { type: 'careers_inbox', fullName: 'Jobs' }),
    ).toMatchObject({ ok: false });
    expect(await actions.removePitchRecipientAction(pitchId, 'abc')).toMatchObject({ ok: false });
  });

  it.each(onPitch)('%s does not touch another user’s pitch', async (_name, call) => {
    const before = await mine();
    signedIn = { id: ravi, kind: 'candidate' };
    expect(await call(pitchId)).toEqual({ ok: false, error: 'That pitch was not found.' });
    // The same answer as for a pitch that does not exist, and for an id that is not a number.
    expect(await call(987_654)).toEqual({ ok: false, error: 'That pitch was not found.' });
    expect(await call(`${pitchId}`)).toEqual({ ok: false, error: 'That pitch was not found.' });
    const after = await mine();
    expect(after.status).toBe(before.status);
    expect(after.documents!.email.versionNo).toBe(1);
    expect(after.recipients).toEqual(before.recipients);
    expect(after.sizeTier).toBeNull();
  });

  it.each([
    ...onPitch,
    ['startPitchAction', () => actions.startPitchAction(world.roleId)] as const,
  ])('%s refuses a signed-out caller and a hiring user', async (_name, call) => {
    signedIn = null;
    expect(await call(pitchId)).toMatchObject({ ok: false });
    signedIn = { id: await createTestUser('hiring', 'hiring'), kind: 'hiring' };
    expect(await call(pitchId)).toMatchObject({ ok: false });
    expect((await mine()).documents!.email.versionNo).toBe(1);
  });
});

describe('GET /api/pitches/[id]/status', () => {
  const call = (id: string | number) =>
    getStatus(new Request(`http://localhost:3100/api/pitches/${id}/status`), {
      params: Promise.resolve({ id: String(id) }),
    });

  it('says where the caller’s own pitch has got to, and nothing else', async () => {
    const response = await call(pitchId);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'needs_review',
      stage: 'done',
      checkStatus: 'idle',
      // When a draft of their own AI was refused, so that the page knows of a new one.
      heldAt: null,
    });
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('answers 404 for another user’s pitch, a missing one and a malformed id', async () => {
    signedIn = { id: ravi, kind: 'candidate' };
    expect((await call(pitchId)).status).toBe(404);
    signedIn = { id: world.asha, kind: 'candidate' };
    expect((await call(987_654)).status).toBe(404);
    expect((await call('abc')).status).toBe(404);
  });

  it('refuses a signed-out caller and a hiring user', async () => {
    signedIn = null;
    expect((await call(pitchId)).status).toBe(401);
    signedIn = { id: await createTestUser('hiring', 'hiring'), kind: 'hiring' };
    expect((await call(pitchId)).status).toBe(403);
  });
});
