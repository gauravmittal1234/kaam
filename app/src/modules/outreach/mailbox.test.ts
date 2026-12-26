import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { getMailbox } from '@/modules/mailbox';
import { approvePitch, getPitch } from '@/modules/pitch';
import { buildPorts, overridePorts } from '@/ports/registry';
import type { FakeGoogle } from '@/test/fake-google';
import { connectMailbox, useFakeGoogle } from '@/test/google';
import {
  approveAsShown,
  eventKinds,
  messageRow,
  messagesOf,
  type OutreachWorld,
  PRIYA,
  sendPitch,
  setUpOutreachWorld,
} from '@/test/outreach';
import { createTestUser } from '@/test/users';
import {
  checkReplies,
  disconnectOwnMailbox,
  getConversation,
  getTrackerPitch,
  listConversations,
  mailState,
  requestSend,
  runSend,
  saveDraft,
  saveReplyDraft,
  sendDraft,
  settleSend,
} from './index';

/** Outreach through a connected Gmail: the real adapter and tables, and a stand-in for Google. */

const ASHA = 'asha.fictional@gmail.example';
const OTHER = 'asha.other@gmail.example';
const SEND = 'POST /gmail/v1/users/me/messages/send';
const MINUTE = 60_000;
const NOW = new Date();
const LATER = new Date(NOW.getTime() + 11 * MINUTE);

let google: FakeGoogle;
let stop: () => Promise<void>;
let world: OutreachWorld;
let ravi: number;

beforeEach(async () => {
  ({ google, stop } = await useFakeGoogle());
  world = await setUpOutreachWorld();
  ravi = await createTestUser('ravi');
  overridePorts({ mail: buildPorts(getConfig()).mail });
});
afterEach(() => stop());
afterAll(() => closeDb());

const connect = (address = ASHA) => connectMailbox(google, world.asha, address);
const reply = (threadId: string, body = 'Happy to talk on Tuesday') =>
  google.receive(threadId, { from: `Priya Example <${PRIYA}>`, body });
const threadOf = async (messageId: number) => (await messageRow(messageId)).provider_thread_id!;

/** Press Send while Gmail loses its answer. `didGo` says whether the message really went. */
async function inDoubt(didGo: boolean): Promise<number> {
  await approvePitch(world.asha, world.pitchId, { now: NOW });
  const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
  google.failNext(/messages\/send$/, 503, {}, { afterwards: didGo });
  await runSend(messageId, { now: NOW, finalAttempt: true });
  expect(await messageRow(messageId)).toMatchObject({ status: 'sending' });
  return messageId;
}

describe('which mailbox a message goes from', () => {
  it('says whether one is connected, whose address it is, and when it needs reconnecting', async () => {
    expect(await mailState(world.asha)).toEqual({ state: 'not_connected', address: null });
    await connect();
    expect(await mailState(world.asha)).toEqual({ state: 'ready', address: ASHA });
    await getPool().query(`UPDATE mailboxes SET status = 'needs_reconnect'`);
    expect(await mailState(world.asha)).toEqual({ state: 'needs_reconnect', address: ASHA });
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toThrow(/Reconnect/);
  });

  it('refuses Send with no mailbox, and sends from the connected one', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toThrow(
      /not connected/,
    );
    await connect();
    await sendPitch(world, NOW);
    expect(google.mail).toMatchObject([{ address: ASHA, labels: ['SENT'] }]);
    expect((await getPitch(world.asha, world.pitchId))!.sentAt).not.toBeNull();
  });

  it('does not send from another mailbox than the one shown when Send was pressed', async () => {
    await connect();
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await disconnectOwnMailbox(world.asha);
    await connect(OTHER);
    await runSend(messageId, { now: NOW });
    expect(await messageRow(messageId)).toMatchObject({
      status: 'failed',
      failure: expect.stringMatching(/mailbox/),
    });
    expect(google.mail).toHaveLength(0);
  });

  it('reads old threads only through the mailbox they were started from', async () => {
    await connect();
    const first = await sendPitch(world, NOW);
    await disconnectOwnMailbox(world.asha);
    await connect(OTHER);
    google.requests.length = 0;
    reply(await threadOf(first));
    expect(await checkReplies(world.pitchId)).toBe(0);
    expect(google.requests).toEqual([]);
    // The first address again: its threads are read again.
    await disconnectOwnMailbox(world.asha);
    await connect();
    expect(await checkReplies(world.pitchId)).toBe(1);
  });

  it('sends no follow-up while replies to the pitch cannot be checked', async () => {
    await connect();
    await sendPitch(world, NOW);
    const followUp = (await messagesOf(world.pitchId)).find((row) => row.kind === 'follow_up')!;
    await saveDraft(world.asha, followUp.id, { subject: 'Hello', body: 'A short note.' });
    await approveAsShown(world.asha, followUp.id, { now: NOW });
    await disconnectOwnMailbox(world.asha);
    await connect(OTHER);
    await expect(sendDraft(world.asha, followUp.id, { now: NOW })).rejects.toThrow(
      /sent from another mailbox/,
    );
    expect(google.mail).toHaveLength(1);
  });
});

describe('disconnecting', () => {
  it('deletes what was read from the mailbox and keeps the tracker', async () => {
    await connect();
    const first = await sendPitch(world, NOW);
    reply(await threadOf(first), 'SECRET-REPLY-TEXT');
    await checkReplies(world.pitchId);
    await saveReplyDraft(world.asha, world.pitchId, { body: 'Tuesday works' });
    expect(await disconnectOwnMailbox(world.asha)).toBe('revoked');

    expect(await getMailbox(world.asha)).toBeNull();
    const { rows } = await getPool().query(
      `SELECT concat((SELECT json_agg(r) FROM outreach_replies r),
                     (SELECT json_agg(e) FROM outreach_events e WHERE kind = 'reply_received'),
                     (SELECT json_agg(m) FROM outreach_messages m WHERE kind = 'reply' AND status <> 'cancelled'))
              AS everything`,
    );
    expect(rows[0].everything).not.toMatch(/SECRET-REPLY-TEXT|priya@|Priya/);
    const tracker = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(tracker).toMatchObject({ stage: 'replied', replyCount: 1 });
    expect(await eventKinds(world.pitchId)).toContain('reply_received');
    const conversation = (await getConversation(world.asha, world.pitchId))!;
    expect(conversation.replyTo).toBeNull();
    expect(conversation.draft).toBeNull();
    const entry = conversation.entries.find((item) => item.type === 'reply');
    expect(entry).toMatchObject({ reply: { isDeleted: true, isUnread: false } });
    expect((await listConversations(world.asha))[0]!.lastReplyPreview).toMatch(/deleted/);
  });

  it('does not bring the text back on reconnecting, and still takes new replies', async () => {
    await connect();
    const first = await sendPitch(world, NOW);
    reply(await threadOf(first), 'first answer');
    await checkReplies(world.pitchId);
    await disconnectOwnMailbox(world.asha);
    await connect();
    expect(await checkReplies(world.pitchId)).toBe(0);
    reply(await threadOf(first), 'second answer');
    expect(await checkReplies(world.pitchId)).toBe(1);
    const { rows } = await getPool().query('SELECT body FROM outreach_replies ORDER BY id');
    expect(rows).toEqual([{ body: '' }, { body: 'second answer' }]);
  });

  it('stores no reply that was being read while the mailbox was disconnected', async () => {
    await connect();
    const first = await sendPitch(world, NOW);
    reply(await threadOf(first));
    const real = buildPorts(getConfig()).mail;
    overridePorts({
      mail: {
        send: (mail) => real.send(mail),
        lookUp: (query) => real.lookUp(query),
        listThreadReplies: async (query) => {
          const found = await real.listThreadReplies(query);
          expect(found).toHaveLength(1);
          await disconnectOwnMailbox(world.asha);
          return found;
        },
      },
    });
    expect(await checkReplies(world.pitchId)).toBe(0);
    const { rows } = await getPool().query('SELECT id FROM outreach_replies');
    expect(rows).toEqual([]);
  });

  it('leaves another person’s replies alone', async () => {
    await connect();
    const first = await sendPitch(world, NOW);
    reply(await threadOf(first));
    await checkReplies(world.pitchId);
    await connectMailbox(google, ravi, OTHER);
    await disconnectOwnMailbox(ravi);
    const { rows } = await getPool().query('SELECT body FROM outreach_replies');
    expect(rows).toEqual([{ body: 'Happy to talk on Tuesday' }]);
  });
});

describe('settling a send that could not be confirmed', () => {
  const settle = (id: number, answer: 'sent' | 'not_sent', now = LATER) =>
    settleSend(world.asha, id, answer, { now });

  it('is offered only after a while, and only to its owner', async () => {
    await connect();
    const id = await inDoubt(false);
    const soon = new Date(NOW.getTime() + MINUTE);
    const view = async (now: Date) =>
      (await getTrackerPitch(world.asha, world.pitchId, { now }))!.first!;
    expect(await view(soon)).toMatchObject({ isInDoubt: false });
    expect(await view(LATER)).toMatchObject({ isInDoubt: true });
    await expect(settle(id, 'not_sent', soon)).rejects.toThrow(/still checking/);
    await expect(settleSend(ravi, id, 'not_sent', { now: LATER })).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await messageRow(id)).toMatchObject({ status: 'sending' });
  });

  it('"not there" is overruled when Gmail does show the message', async () => {
    await connect();
    const id = await inDoubt(true);
    expect(await settle(id, 'not_sent')).toBe('found');
    expect(await messageRow(id)).toMatchObject({ status: 'sent' });
    expect((await getPitch(world.asha, world.pitchId))!.sentAt).not.toBeNull();
    expect(google.count(SEND)).toBe(1);
  });

  it('"not there" frees the pitch; the old job can never post; Send posts once more', async () => {
    await connect();
    const id = await inDoubt(false);
    const old = (await getPool().query('SELECT send_key FROM outreach_messages')).rows[0].send_key;
    expect(await settle(id, 'not_sent')).toBe('released');
    expect(await messageRow(id)).toMatchObject({ status: 'failed' });
    // A job left over from the first send finds nothing to do.
    await runSend(id, { now: LATER });
    expect(google.mail).toHaveLength(0);

    await requestSend(world.asha, world.pitchId, { now: LATER });
    await runSend(id, { now: LATER });
    const row = (
      await getPool().query('SELECT send_key, status FROM outreach_messages WHERE id = $1', [id])
    ).rows[0];
    expect(row).toMatchObject({ status: 'sent' });
    expect(row.send_key).not.toBe(old);
    expect(google.mail).toHaveLength(1);
  });

  it('"not there" changes nothing while Gmail cannot be asked', async () => {
    await connect();
    const id = await inDoubt(false);
    google.failNext(/messages$/, 503);
    await expect(settle(id, 'not_sent')).rejects.toThrow(/could not be checked/);
    google.endAccess(ASHA);
    google.dropAccessTokens();
    await expect(settle(id, 'not_sent')).rejects.toThrow(/Reconnect/);
    expect(await messageRow(id)).toMatchObject({ status: 'sending' });
  });

  it('takes the candidate’s word when that mailbox is no longer connected', async () => {
    await connect();
    const id = await inDoubt(false);
    await disconnectOwnMailbox(world.asha);
    expect(await settle(id, 'not_sent')).toBe('released');
    expect(await messageRow(id)).toMatchObject({ status: 'failed' });
  });

  it('"it is there" records the message Gmail shows, with its thread', async () => {
    await connect();
    const id = await inDoubt(true);
    expect(await settle(id, 'sent')).toBe('found');
    reply(await threadOf(id));
    expect(await checkReplies(world.pitchId)).toBe(1);
  });

  it('"it is there" is believed when Gmail does not show it, and says replies cannot be seen', async () => {
    await connect();
    const id = await inDoubt(false);
    expect(await settle(id, 'sent')).toBe('recorded');
    const tracker = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(tracker).toMatchObject({ stage: 'sent', first: { status: 'sent', isSettled: true } });
    expect(tracker.followUps.length).toBeGreaterThan(0);
    expect(await checkReplies(world.pitchId)).toBe(0);
    await expect(requestSend(world.asha, world.pitchId, { now: LATER })).rejects.toThrow(
      /already been sent/,
    );
    expect(google.count(SEND)).toBe(1);
  });

  it('two answers at once settle it once', async () => {
    await connect();
    const id = await inDoubt(false);
    const results = await Promise.allSettled([settle(id, 'sent'), settle(id, 'not_sent')]);
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    const { status } = await messageRow(id);
    const isSent = results[0]!.status === 'fulfilled';
    expect(status).toBe(isSent ? 'sent' : 'failed');
  });
});
