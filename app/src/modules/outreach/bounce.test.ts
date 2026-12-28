import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { addDoNotContact } from '@/modules/pitch';
import { resetPorts } from '@/ports/registry';
import {
  approveAsShown,
  CAREERS,
  eventKinds,
  FARAH,
  messageRow,
  messagesOf,
  type OutreachWorld,
  PRIYA,
  RAVI,
  sendPitch,
  setUpOutreachWorld,
} from '@/test/outreach';
import { onlyCopyFailed, staleName } from './bounce';
import {
  checkReplies,
  getConversation,
  getTrackerPitch,
  runSend,
  saveDraft,
  sendDraft,
  setReplyCategory,
  setStage,
} from './index';

let world: OutreachWorld;
const NOW = new Date('2026-12-26T06:00:00Z');
const LATER = new Date('2026-12-26T07:00:00Z');
afterEach(() => resetPorts());
afterAll(() => closeDb());

const followUp = async (step = 1) =>
  (await messagesOf(world.pitchId)).find((r) => r.step === step)!;
const view = async () => (await getTrackerPitch(world.asha, world.pitchId, { now: LATER }))!;

async function bounce(messageId: number, body = 'Address not found.') {
  const { provider_thread_id: thread } = await messageRow(messageId);
  world.mail.simulateReply(thread!, {
    from: 'mailer-daemon@tidewater.example',
    bodyText: body,
    receivedAt: LATER,
    isBounce: true,
  });
  await checkReplies(world.pitchId, { now: LATER });
}

describe('when an address does not work', () => {
  let firstId: number;
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    firstId = await sendPitch(world, NOW);
    world.notices.length = 0;
  });

  it('makes the same email ready for the next person, and sends nothing', async () => {
    const asked = world.llm.requests.length;
    const mails = world.mail.sent.length;
    await bounce(firstId);
    const first = await messageRow(firstId);
    const next = await followUp();
    expect(next).toMatchObject({
      status: 'needs_approval',
      to_email: FARAH,
      cc_email: null,
      subject: first.subject,
      body: first.body!.replace('Hi Priya,', 'Hi Farah,'),
      approved_hash: null,
    });
    expect((await followUp(2)).status).toBe('planned');
    expect(world.mail.sent).toHaveLength(mails);
    expect(world.llm.requests).toHaveLength(asked);
    expect((await view()).followUps[0]!.replaces).toEqual({
      name: 'Priya Example',
      staleName: null,
      carriesFiles: true,
    });
    // Told once, with nobody named.
    expect(world.notices).toHaveLength(1);
    expect(JSON.stringify(world.notices)).not.toMatch(/Priya|Farah|Tidewater|tidewater/);
    await checkReplies(world.pitchId, { now: LATER });
    expect(world.notices).toHaveLength(1);
  });

  it('goes with the case study and the resume, once it is approved and sent', async () => {
    await bounce(firstId);
    const { id } = await followUp();
    await expect(sendDraft(world.asha, id, { now: LATER })).rejects.toThrow();
    await approveAsShown(world.asha, id, { now: LATER });
    await sendDraft(world.asha, id, { now: LATER });
    await runSend(id, { now: LATER });
    const [first, second] = world.mail.sent;
    expect(second).toMatchObject({ to: [FARAH], cc: [], subject: first!.subject });
    const files = (mail: typeof first) => mail!.attachments?.map((file) => file.filename);
    expect(files(second)).toEqual(files(first));
    expect(files(second)).toHaveLength(2);
    // That one fails too: the last person known, then nobody.
    await bounce(id);
    const last = await followUp(2);
    expect(last).toMatchObject({ status: 'needs_approval', to_email: CAREERS });
    expect(last.body).toMatch(/^Hello,\n/);
    await approveAsShown(world.asha, last.id, { now: LATER });
    await sendDraft(world.asha, last.id, { now: LATER });
    await runSend(last.id, { now: LATER });
    await bounce(last.id);
    expect((await messagesOf(world.pitchId)).map((row) => row.status)).toEqual([
      'sent',
      'sent',
      'sent',
    ]);
  });

  it('passes over an address on the do-not-contact list', async () => {
    await addDoNotContact({ kind: 'address', value: FARAH, reason: 'asked' });
    await bounce(firstId);
    expect((await followUp()).status).toBe('planned');
    expect(await followUp(2)).toMatchObject({ status: 'needs_approval', to_email: CAREERS });
  });

  it('leaves alone a follow-up the candidate is already on, and an application that has ended', async () => {
    const { id } = await followUp();
    await saveDraft(world.asha, id, { subject: 'Mine', body: 'My own words.' });
    await bounce(firstId);
    expect(await messageRow(id)).toMatchObject({ body: 'My own words.' });
    expect((await followUp(2)).status).toBe('planned');
    expect(world.notices).toHaveLength(0);

    world = await setUpOutreachWorld();
    firstId = await sendPitch(world, NOW);
    await setStage(world.asha, world.pitchId, 'closed', { now: LATER });
    await bounce(firstId);
    expect((await messagesOf(world.pitchId)).map((row) => row.status)).toEqual([
      'sent',
      'cancelled',
      'cancelled',
    ]);
  });

  it('takes it back when the candidate says it was no bounce', async () => {
    await bounce(firstId);
    const replies = (await getConversation(world.asha, world.pitchId))!.entries.flatMap((entry) =>
      entry.type === 'reply' ? [entry.reply] : [],
    );
    await setReplyCategory(world.asha, replies[0]!.id, 'auto_reply', { now: LATER });
    expect(await followUp()).toMatchObject({ status: 'planned', body: null, subject: null });
    expect((await view()).followUps[0]!.replaces).toBeUndefined();
    expect((await messageRow(firstId)).bounced_at).toBeNull();
  });

  it('does not take a failed copy for a failed email', async () => {
    await bounce(firstId, `Delivery to ${RAVI} failed: no such user.`);
    expect((await messageRow(firstId)).bounced_at).toBeNull();
    expect((await followUp()).status).toBe('planned');
    expect(await eventKinds(world.pitchId)).toContain('bounced');
    expect((await view()).timeline.find((event) => event.kind === 'bounced')!.detail).toContain(
      'The email itself went.',
    );
  });
});

it('reads which address failed only when the notice names one', () => {
  const message = { toEmail: PRIYA, ccEmail: RAVI };
  expect(onlyCopyFailed(message, `no such user: ${RAVI.toUpperCase()}`)).toBe(true);
  expect(onlyCopyFailed(message, `${PRIYA} and ${RAVI}`)).toBe(false);
  expect(onlyCopyFailed(message, 'Address not found')).toBe(false);
  expect(onlyCopyFailed({ toEmail: PRIYA, ccEmail: null }, RAVI)).toBe(false);
});

it('sees when the first person’s name is still in the text', () => {
  expect(staleName('Dear Priya, …', 'Priya Example', 'Farah Example')).toBe('Priya');
  expect(staleName('Hi Farah, …', 'Priya Example', 'Farah Example')).toBeNull();
  expect(staleName('Priyanka said', 'Priya Example', null)).toBeNull();
  expect(staleName('Dear Priya', 'Priya One', 'Priya Two')).toBeNull();
  expect(staleName('Dear all', null, 'Farah')).toBeNull();
});
