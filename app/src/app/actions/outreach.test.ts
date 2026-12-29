import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { getConversation, getTrackerPitch, runSend } from '@/modules/outreach';
import { addRecipient, approvePitch, getPitch, PITCH_CHANGED } from '@/modules/pitch';
import { resetPorts } from '@/ports/registry';
import {
  eventKinds,
  messagesOf,
  PRIYA,
  sendPitch,
  setUpOutreachWorld,
  type OutreachWorld,
} from '@/test/outreach';
import { addCandidate } from '@/test/pitch';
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

const actions = await import('./outreach');
const dev = await import('./dev');

let world: OutreachWorld;
let other: number;
const NOW = new Date('2026-12-26T06:00:00Z');

beforeEach(async () => {
  world = await setUpOutreachWorld();
  other = await addCandidate('other');
  signedIn = { id: world.asha, kind: 'candidate' };
});
afterEach(() => {
  resetPorts();
  resetConfig();
  delete process.env.DEV_TOOLS;
  delete process.env.MAIL_ADAPTER;
});
afterAll(() => closeDb());

const snapshot = async () =>
  JSON.stringify([
    await messagesOf(world.pitchId),
    await eventKinds(world.pitchId),
    (
      await getPool().query(
        'SELECT stage, is_page_enabled FROM pitch_outreach WHERE pitch_id = $1',
        [world.pitchId],
      )
    ).rows,
    (await getPool().query('SELECT category, seen_at FROM outreach_replies ORDER BY id')).rows,
  ]);

/** A sent pitch with one reply, a follow-up id and the reply's id. */
async function sentWithReply() {
  const first = await sendPitch(world, NOW);
  const rows = await messagesOf(world.pitchId);
  world.mail.simulateReply(rows[0]!.provider_thread_id!, {
    from: PRIYA,
    bodyText: 'Out of office.',
    isAutoSubmitted: true,
  });
  const { checkReplies } = await import('@/modules/outreach');
  await checkReplies(world.pitchId);
  const replyId = (await getPool().query<{ id: number }>('SELECT id FROM outreach_replies'))
    .rows[0]!.id;
  return { first, followUpId: rows[1]!.id, replyId };
}

/** Every action, called with harmless arguments against the given ids. */
const everyAction = (ids: { followUpId: number; replyId: number }) =>
  [
    ['sendPitchAction', () => actions.sendPitchAction(world.pitchId, SHOWN)],
    ['requestDraftAction', () => actions.requestDraftAction(ids.followUpId)],
    ['requestReplyDraftAction', () => actions.requestReplyDraftAction(world.pitchId)],
    ['saveDraftAction', () => actions.saveDraftAction(ids.followUpId, { subject: 's', body: 'b' })],
    ['saveReplyDraftAction', () => actions.saveReplyDraftAction(world.pitchId, { body: 'b' })],
    ['approveDraftAction', () => actions.approveDraftAction(ids.followUpId, 'f'.repeat(64))],
    ['sendDraftAction', () => actions.sendDraftAction(ids.followUpId)],
    ['sendReplyAction', () => actions.sendReplyAction(ids.followUpId, SHOWN)],
    ['settleSendAction', () => actions.settleSendAction(ids.followUpId, 'not_sent')],
    ['discardDraftAction', () => actions.discardDraftAction(ids.followUpId)],
    ['cancelFollowUpsAction', () => actions.cancelFollowUpsAction(world.pitchId)],
    ['setReplyCategoryAction', () => actions.setReplyCategoryAction(ids.replyId, 'interested')],
    ['setStageAction', () => actions.setStageAction(world.pitchId, 'offer')],
    [
      'markSelfSentAction',
      () => actions.markSelfSentAction(world.pitchId, { via: 'linkedin', on: '2026-12-27' }),
    ],
    ['undoSelfSentAction', () => actions.undoSelfSentAction(world.pitchId)],
    ['discardPitchAction', () => actions.discardPitchAction(world.pitchId)],
    ['dismissAnswerAction', () => actions.dismissAnswerAction(world.pitchId)],
    ['setPageEnabledAction', () => actions.setPageEnabledAction(world.pitchId, false)],
    ['markConversationSeenAction', () => actions.markConversationSeenAction(world.pitchId)],
  ] as const;

/** Well formed, and not what is stored. */
const SHOWN = {
  fingerprint: '0'.repeat(64),
  from: null,
  isRolishNoticeShown: false,
  isSourcesNoticeShown: false,
};
/** What the screen would say now. */
const shown = async () => ({
  ...SHOWN,
  fingerprint: (await getPitch(world.asha, world.pitchId))!.approval.fingerprint!,
});

describe('outreach actions', () => {
  it('approve and send exactly what was on the owner’s screen, in one press', async () => {
    const seen = await shown();
    // Without saying what was on the screen, nothing is approved and nothing goes.
    for (const bad of [undefined, {}, { ...seen, fingerprint: 'x' }, { ...seen, from: 7 }]) {
      expect(await actions.sendPitchAction(world.pitchId, bad)).toMatchObject({ ok: false });
    }
    expect(await actions.sendPitchAction(world.pitchId, SHOWN)).toEqual({
      ok: false,
      error: PITCH_CHANGED,
    });
    expect((await getPitch(world.asha, world.pitchId))!.status).toBe('needs_review');
    expect(await messagesOf(world.pitchId)).toHaveLength(0);

    expect(await actions.sendPitchAction(world.pitchId, seen)).toMatchObject({ ok: true });
    expect((await getPitch(world.asha, world.pitchId))!.status).toBe('approved');
    await runSend((await messagesOf(world.pitchId))[0]!.id);
    expect(world.mail.sent).toHaveLength(1);
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page!.areSourcesShown).toBe(false);
  });

  it('send nothing when the words or the people changed after the screen was read', async () => {
    const seen = await shown();
    await approvePitch(world.asha, world.pitchId);
    await addRecipient(world.asha, world.pitchId, {
      type: 'hiring_manager',
      fullName: 'Someone Example',
      email: 'someone@tidewater.example',
    });
    expect(await actions.sendPitchAction(world.pitchId, seen)).toEqual({
      ok: false,
      error: PITCH_CHANGED,
    });
    expect(await messagesOf(world.pitchId)).toHaveLength(0);
  });

  it('send nothing from another address than the one on the screen', async () => {
    const seen = { ...(await shown()), from: 'old.address@gmail.example' };
    expect(await actions.sendPitchAction(world.pitchId, seen)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/mailbox this goes from changed/),
    });
    expect(await messagesOf(world.pitchId)).toHaveLength(0);
  });

  it('show source notes on the page only when the screen said so', async () => {
    await actions.sendPitchAction(world.pitchId, {
      ...(await shown()),
      isSourcesNoticeShown: true,
    });
    await runSend((await messagesOf(world.pitchId))[0]!.id);
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page!.areSourcesShown).toBe(true);
  });

  it('carry a follow-up from a typed draft to a queued send, and the page and stage changes', async () => {
    const { followUpId, replyId } = await sentWithReply();
    expect(
      await actions.saveDraftAction(followUpId, { subject: 'A note', body: 'Hello Farah.' }),
    ).toEqual({ ok: true });
    expect(await actions.sendDraftAction(followUpId)).toMatchObject({ ok: false });
    const shown = (await getTrackerPitch(world.asha, world.pitchId))!.followUps[0]!;
    // Without saying what was on the screen, nothing is approved.
    expect(await actions.approveDraftAction(followUpId)).toMatchObject({ ok: false });
    expect(await actions.approveDraftAction(followUpId, shown.fingerprint)).toEqual({ ok: true });
    expect(await actions.sendDraftAction(followUpId)).toEqual({ ok: true });
    expect((await messagesOf(world.pitchId))[1]!.status).toBe('queued');

    expect(await actions.setReplyCategoryAction(replyId, 'interested')).toEqual({ ok: true });
    expect(await actions.saveReplyDraftAction(world.pitchId, { body: 'Thank you.' })).toMatchObject(
      {
        ok: true,
      },
    );
    expect((await getConversation(world.asha, world.pitchId))!.draft!.body).toBe('Thank you.');
    expect(await actions.setStageAction(world.pitchId, 'interview')).toEqual({ ok: true });
    expect(await actions.setPageEnabledAction(world.pitchId, false)).toEqual({ ok: true });
    const view = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(view.stage).toBe('interview');
    expect(view.page!.isEnabled).toBe(false);
  });

  it('approve and send a reply exactly as its window showed it, in one press', async () => {
    const { followUpId, replyId } = await sentWithReply();
    await actions.setReplyCategoryAction(replyId, 'interested');
    await actions.saveReplyDraftAction(world.pitchId, { body: 'Tuesday works.' });
    const { draft } = (await getConversation(world.asha, world.pitchId))!;
    const id = draft!.id;
    const status = async () =>
      (await messagesOf(world.pitchId)).find((row) => row.id === id)!.status;
    const seen = { fingerprint: draft!.fingerprint, from: null };
    for (const bad of [undefined, {}, { ...seen, fingerprint: 'x' }, { ...seen, from: 7 }]) {
      expect(await actions.sendReplyAction(id, bad)).toMatchObject({ ok: false });
    }
    // Other words, another mailbox: nothing is approved and nothing goes.
    expect(await actions.sendReplyAction(id, SHOWN)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/changed after you opened/),
    });
    expect(
      await actions.sendReplyAction(id, { ...seen, from: 'old.address@gmail.example' }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/mailbox/) });
    await actions.saveDraftAction(id, { subject: 'Re: x', body: 'Any day works.' });
    expect(await actions.sendReplyAction(id, seen)).toMatchObject({ ok: false });
    expect(await status()).toBe('needs_approval');

    const now = (await getConversation(world.asha, world.pitchId))!.draft!;
    const pressed = { fingerprint: now.fingerprint, from: null };
    expect(await actions.sendReplyAction(id, pressed)).toEqual({ ok: true });
    // A second press does nothing new.
    expect(await actions.sendReplyAction(id, pressed)).toEqual({ ok: true });
    expect(await status()).toBe('queued');
    await runSend(id);
    expect(world.mail.sent).toHaveLength(2);
    expect(world.mail.sent[1]).toMatchObject({ bodyText: expect.stringContaining('Any day') });
    // A follow-up keeps its own two steps.
    expect(await actions.sendReplyAction(followUpId, seen)).toMatchObject({ ok: false });
  });

  it('reject malformed input without touching anything', async () => {
    const { followUpId, replyId } = await sentWithReply();
    const before = await snapshot();
    for (const result of [
      await actions.saveDraftAction(followUpId, { subject: '', body: '' }),
      await actions.saveDraftAction(followUpId, 'nonsense'),
      await actions.saveDraftAction(followUpId, { subject: 'x', body: 'y'.repeat(5000) }),
      await actions.setStageAction(world.pitchId, 'sent'),
      await actions.setStageAction(world.pitchId, { $ne: null }),
      await actions.setReplyCategoryAction(replyId, 'hired'),
      await actions.setPageEnabledAction(world.pitchId, 'no'),
      await actions.sendPitchAction('1 OR 1=1', SHOWN),
      await actions.approveDraftAction(-1, 'f'.repeat(64)),
      await actions.sendDraftAction(1.5),
    ]) {
      expect(result.ok).toBe(false);
    }
    expect(await snapshot()).toBe(before);
  });

  it.each([
    ['another candidate', () => ({ id: other, kind: 'candidate' as const })],
    ['someone signed out', () => null],
  ])('do nothing for %s, on every action', async (_label, who) => {
    const ids = await sentWithReply();
    const before = await snapshot();
    signedIn = who();
    for (const [name, call] of everyAction(ids)) {
      const result = await call();
      expect(result.ok, name).toBe(false);
    }
    expect(await snapshot()).toBe(before);
    expect(world.mail.sent).toHaveLength(1);
  });

  it('do nothing for a hiring account, on every action', async () => {
    const ids = await sentWithReply();
    const before = await snapshot();
    signedIn = { id: await createTestUser('hiring-user', 'hiring'), kind: 'hiring' };
    for (const [name, call] of everyAction(ids)) {
      const result = await call();
      expect(result, name).toEqual({ ok: false, error: 'You do not have access to this.' });
    }
    expect(await snapshot()).toBe(before);
  });

  it('give another candidate the same answer as for a pitch that does not exist', async () => {
    await sentWithReply();
    signedIn = { id: other, kind: 'candidate' };
    const theirs = await actions.setStageAction(world.pitchId, 'offer');
    const missing = await actions.setStageAction(999_999, 'offer');
    expect(theirs).toEqual(missing);
  });
});

describe('the development reply tool', () => {
  it('is refused unless development tools are on and the mailbox is the development one', async () => {
    signedIn = null;
    process.env.DEV_TOOLS = '0';
    resetConfig();
    expect(await dev.simulateReplyAction(100, { kind: 'reply', body: 'Hi' })).toEqual({
      ok: false,
      error: 'Not found.',
    });
    process.env.DEV_TOOLS = '1';
    process.env.MAIL_ADAPTER = 'fake';
    resetConfig();
    expect(await dev.simulateReplyAction(100, { kind: 'reply', body: 'Hi' })).toEqual({
      ok: false,
      error: 'Not found.',
    });
  });

  it('adds a reply to the development mailbox and queues a look for it', async () => {
    process.env.DEV_TOOLS = '1';
    process.env.MAIL_ADAPTER = 'dev';
    resetConfig();
    resetPorts();
    const { overridePorts } = await import('@/ports/registry');
    const { DevMailboxMail } = await import('@/adapters/mail/dev-mailbox');
    overridePorts({ llm: world.llm, mail: new DevMailboxMail() });
    await actions.sendPitchAction(world.pitchId, await shown());
    await runSend((await messagesOf(world.pitchId))[0]!.id);
    const sentId = (
      await getPool().query<{ id: number }>(
        `SELECT id FROM dev_mailbox_messages WHERE direction = 'out'`,
      )
    ).rows[0]!.id;
    await getPool().query('DELETE FROM jobs');

    expect(await dev.simulateReplyAction(sentId, { kind: 'reply', body: '' })).toMatchObject({
      ok: false,
    });
    expect(await dev.simulateReplyAction(999_999, { kind: 'reply', body: 'Hi' })).toMatchObject({
      ok: false,
    });
    expect(
      await dev.simulateReplyAction(sentId, { kind: 'reply', body: 'Happy to talk.' }),
    ).toEqual({ ok: true });
    const jobs = await getPool().query<{ kind: string; payload: unknown }>(
      `SELECT kind, payload FROM jobs WHERE status = 'queued'`,
    );
    expect(jobs.rows).toEqual([
      { kind: 'outreach.check_replies', payload: { pitchId: world.pitchId } },
    ]);
    world.llm.script({ category: 'wants_call' });
    const { checkReplies } = await import('@/modules/outreach');
    expect(await checkReplies(world.pitchId)).toBe(1);
    expect((await getTrackerPitch(world.asha, world.pitchId))!.stage).toBe('replied');
  });
});
