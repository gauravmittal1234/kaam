import { readFile } from 'node:fs/promises';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { getMailbox } from '@/modules/mailbox';
import { approvePitch, getPitch, saveDocument } from '@/modules/pitch';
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
  discardDraft,
  disconnectOwnMailbox,
  getConversation,
  getTrackerPitch,
  listConversations,
  mailState,
  requestSend,
  runSend,
  runTick,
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
    const thrownAway = await saveReplyDraft(world.asha, world.pitchId, { body: 'SECRET-DRAFT' });
    await discardDraft(world.asha, thrownAway.messageId);
    await saveReplyDraft(world.asha, world.pitchId, { body: 'Tuesday works, Priya' });
    expect(await disconnectOwnMailbox(world.asha)).toBe('revoked');

    expect(await getMailbox(world.asha)).toBeNull();
    const { rows } = await getPool().query(
      `SELECT concat((SELECT json_agg(r) FROM outreach_replies r),
                     (SELECT json_agg(e) FROM outreach_events e WHERE kind = 'reply_received'),
                     (SELECT json_agg(m) FROM outreach_messages m WHERE kind = 'reply'))
              AS everything`,
    );
    expect(rows[0].everything).not.toMatch(/SECRET|priya@|Priya/);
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

  it('a reply draft that is thrown away keeps nothing, connected or not', async () => {
    await connect();
    const first = await sendPitch(world, NOW);
    reply(await threadOf(first));
    await checkReplies(world.pitchId);
    const { messageId } = await saveReplyDraft(world.asha, world.pitchId, { body: 'Hi Priya' });
    await discardDraft(world.asha, messageId);
    const { rows } = await getPool().query('SELECT * FROM outreach_messages WHERE id = $1', [
      messageId,
    ]);
    expect(rows[0]).toMatchObject({ status: 'cancelled', to_email: '', to_name: null });
    expect(JSON.stringify(rows[0])).not.toMatch(/Priya|priya@/);
    // Another can be started: the reply itself is still there.
    await saveReplyDraft(world.asha, world.pitchId, { body: 'Tuesday works' });
    expect((await getConversation(world.asha, world.pitchId))!.draft).toMatchObject({
      toEmail: PRIYA,
    });
  });

  it('an answer that was in doubt while disconnecting is erased once it turns out not to have gone', async () => {
    await connect();
    const first = await sendPitch(world, NOW);
    reply(await threadOf(first));
    await checkReplies(world.pitchId);
    const { messageId } = await saveReplyDraft(world.asha, world.pitchId, { body: 'Hi Priya' });
    await approveAsShown(world.asha, messageId, { now: NOW });
    await sendDraft(world.asha, messageId, { now: NOW });
    google.failNext(/messages\/send$/, 503);
    await runSend(messageId, { now: NOW, finalAttempt: true });
    expect(await messageRow(messageId)).toMatchObject({ status: 'sending' });
    await disconnectOwnMailbox(world.asha);
    expect(await settleSend(world.asha, messageId, 'not_sent', { now: LATER })).toBe('released');
    expect(JSON.stringify(await messageRow(messageId))).not.toMatch(/Priya|priya@/);
  });

  it('the migration clears drafts thrown away before this, and nothing else', async () => {
    await connect();
    const first = await sendPitch(world, NOW);
    reply(await threadOf(first));
    await checkReplies(world.pitchId);
    const { messageId } = await saveReplyDraft(world.asha, world.pitchId, { body: 'Hi Priya' });
    const run = async () => {
      const file = await readFile('drizzle/20261227_0600_erase_discarded_reply_drafts.sql', 'utf8');
      await getPool().query(file.slice(0, file.indexOf('INSERT INTO schema_migrations')));
    };
    await run();
    expect(await messageRow(messageId)).toMatchObject({ body: 'Hi Priya', to_email: PRIYA });
    await getPool().query(`UPDATE outreach_messages SET status = 'cancelled' WHERE id = $1`, [
      messageId,
    ]);
    await run();
    expect(JSON.stringify(await messageRow(messageId))).not.toMatch(/Priya|priya@/);
    expect(await messageRow(first)).toMatchObject({ to_email: PRIYA });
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

describe('a database failure around the moment Gmail takes the message', () => {
  const FINISH = `CHECK (finished_at IS NULL)`;
  /** Run while the record of sends in flight refuses a write. */
  async function whileRefused<T>(rule: string, work: () => Promise<T>): Promise<T> {
    await getPool().query(
      `ALTER TABLE mail_send_attempts ADD CONSTRAINT test_refuse ${rule} NOT VALID`,
    );
    try {
      return await work();
    } finally {
      await getPool().query('ALTER TABLE mail_send_attempts DROP CONSTRAINT test_refuse');
    }
  }
  /** What a candidate does after reading "Nothing was sent": change it, approve, send. */
  async function editAndSendAgain(messageId: number) {
    const { body } = (await getPitch(world.asha, world.pitchId))!.documents!.email;
    await saveDocument(world.asha, world.pitchId, 'email', { title: 'A new subject', body });
    await approvePitch(world.asha, world.pitchId, { now: LATER });
    await requestSend(world.asha, world.pitchId, { now: LATER });
    await runSend(messageId, { now: LATER, finalAttempt: true });
  }

  it('on the last try: the message counts as sent, and an edited one cannot follow it', async () => {
    await connect();
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await whileRefused(FINISH, () => runSend(messageId, { now: NOW, finalAttempt: true }));

    expect(await messageRow(messageId)).toMatchObject({
      status: 'sent',
      failure: null,
      provider_thread_id: google.mail[0]!.threadId,
    });
    await expect(editAndSendAgain(messageId)).rejects.toMatchObject({ code: 'conflict' });
    expect(google.mail).toHaveLength(1);
  });

  it('when an earlier send is found again, the same', async () => {
    await connect();
    const id = await inDoubt(true);
    await whileRefused(FINISH, () => runSend(id, { now: LATER, finalAttempt: true }));
    expect(await messageRow(id)).toMatchObject({ status: 'sent', failure: null });
    expect(google.mail).toHaveLength(1);
  });

  it('while a send in doubt is looked at again: it stays in doubt', async () => {
    await connect();
    const id = await inDoubt(true);
    await whileRefused('CHECK (false)', () => runSend(id, { now: LATER, finalAttempt: true }));
    const row = await messageRow(id);
    expect(row.status).toBe('sending');
    expect(row.failure).not.toMatch(/nothing was sent/i);
    await expect(editAndSendAgain(id)).rejects.toMatchObject({ code: 'conflict' });
    await runSend(id, { now: LATER });
    expect(await messageRow(id)).toMatchObject({ status: 'sent' });
    expect(google.mail).toHaveLength(1);
  });

  it('while the message itself is written down: it is not called unsent, and is found again', async () => {
    await connect();
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await getPool().query(
      'ALTER TABLE outreach_messages ADD CONSTRAINT test_refuse CHECK (handed_at IS NULL) NOT VALID',
    );
    try {
      await expect(runSend(messageId, { now: NOW, finalAttempt: true })).rejects.toThrow();
    } finally {
      await getPool().query('ALTER TABLE outreach_messages DROP CONSTRAINT test_refuse');
    }
    expect(await messageRow(messageId)).toMatchObject({ status: 'sending', failure: null });
    await expect(editAndSendAgain(messageId)).rejects.toMatchObject({ code: 'conflict' });
    await runSend(messageId, { now: LATER });
    expect(await messageRow(messageId)).toMatchObject({ status: 'sent' });
    expect(google.mail).toHaveLength(1);
  });
});

it('says that Gmail refused, not that it is disconnected, when Gmail gives an unknown reason', async () => {
  await connect();
  await approvePitch(world.asha, world.pitchId, { now: NOW });
  const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
  google.failNext(/messages\/send$/, 403, { error: { errors: [{ reason: 'domainPolicy' }] } });
  await runSend(messageId, { now: NOW });
  const row = await messageRow(messageId);
  expect(row.status).toBe('failed');
  expect(row.failure).toMatch(/Gmail refused.*Nothing was sent/);
  expect(row.failure).not.toMatch(/not connected|Reconnect/);
  expect(await mailState(world.asha)).toMatchObject({ state: 'ready' });
  // It was refused for certain, so Send works again.
  await requestSend(world.asha, world.pitchId, { now: LATER });
  await runSend(messageId, { now: LATER });
  expect(google.mail).toHaveLength(1);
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

  describe('taken as sent on the candidate’s word, while Gmail does not show it', () => {
    /** Its Sent folder catches up later: `appear` puts the message there, as a late search does. */
    async function settledUnseen() {
      await connect();
      const id = await inDoubt(true);
      const [hidden] = google.mail.splice(0, 1);
      expect(await settle(id, 'sent')).toBe('recorded');
      return { id, thread: hidden!.threadId, appear: () => google.mail.push(hidden!) };
    }
    const due = new Date(NOW.getTime() + 30 * 24 * 60 * MINUTE);
    const draftJobs = async () =>
      (await getPool().query(`SELECT id FROM jobs WHERE kind = 'outreach.draft'`)).rowCount;
    async function approvedFollowUp() {
      const next = (await messagesOf(world.pitchId)).find((row) => row.kind === 'follow_up')!;
      await saveDraft(world.asha, next.id, { subject: 'Hello', body: 'A short note.' });
      await approveAsShown(world.asha, next.id, { now: LATER });
      return next.id;
    }

    it('no follow-up is drafted or sent: a reply could be waiting unseen', async () => {
      await settledUnseen();
      await runTick({ now: due });
      expect(await draftJobs()).toBe(0);
      expect(await getTrackerPitch(world.asha, world.pitchId)).toMatchObject({
        areRepliesUnseen: true,
      });
      const next = await approvedFollowUp();
      await expect(sendDraft(world.asha, next, { now: LATER })).rejects.toThrow(
        /cannot tell whether anyone replied/,
      );
      // Also when it was queued before, by an earlier version of the app.
      await getPool().query(
        `UPDATE outreach_messages SET status = 'queued', queued_at = $2,
           mailbox_id = (SELECT id FROM mailboxes LIMIT 1) WHERE id = $1`,
        [next, LATER],
      );
      await runSend(next, { now: LATER });
      expect(await messageRow(next)).toMatchObject({
        status: 'failed',
        failure: expect.stringMatching(/cannot tell whether anyone replied/),
      });
      expect(google.mail).toHaveLength(0);
    });

    it('is looked for again; once Gmail shows it, its replies are read and follow-ups go on', async () => {
      const { id, thread, appear } = await settledUnseen();
      expect(await checkReplies(world.pitchId)).toBe(0);
      expect(await threadOf(id)).toBeNull();
      appear();
      expect(await checkReplies(world.pitchId)).toBe(0);
      expect(await threadOf(id)).toBe(thread);
      expect(await getTrackerPitch(world.asha, world.pitchId)).toMatchObject({
        areRepliesUnseen: false,
        first: { isSettled: false },
      });
      await runTick({ now: due });
      expect(await draftJobs()).toBeGreaterThan(0);
      const next = await approvedFollowUp();
      await sendDraft(world.asha, next, { now: LATER });
      await runSend(next, { now: LATER });
      expect(await messageRow(next)).toMatchObject({ status: 'sent' });
      expect(google.count(SEND)).toBe(2);
    });

    it('a reply that was waiting unseen cancels the follow-ups', async () => {
      const { thread, appear } = await settledUnseen();
      appear();
      reply(thread, 'Yes, let us talk');
      expect(await checkReplies(world.pitchId)).toBe(1);
      const kinds = (await messagesOf(world.pitchId)).filter((row) => row.kind === 'follow_up');
      expect(new Set(kinds.map((row) => row.status))).toEqual(new Set(['cancelled']));
    });

    it('a failed look does not stop the other threads being read', async () => {
      const { appear } = await settledUnseen();
      appear();
      google.failNext(/messages$/, 503);
      expect(await checkReplies(world.pitchId)).toBe(0);
      expect(await getTrackerPitch(world.asha, world.pitchId)).toMatchObject({
        areRepliesUnseen: true,
      });
    });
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
