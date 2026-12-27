import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { enqueueIn } from '@/lib/jobs/queue';
import {
  addDoNotContact,
  approvePitch,
  FOLLOW_UP_GAP_DAYS,
  getApprovedPitch,
  getPitch,
  saveDocument,
} from '@/modules/pitch';
import { MailDeliveryUnknownError, type MailPort, type OutboundMail } from '@/ports/mail';
import { overridePorts, resetPorts } from '@/ports/registry';
import {
  addRecipients,
  approveAsShown,
  eventKinds,
  messageRow,
  messagesOf,
  type OutreachWorld,
  PRIYA,
  RAVI,
  sendPitch,
  setUpOutreachWorld,
} from '@/test/outreach';
import { addCandidate, claimsFrom, draftedPitch, S, verdictsFrom } from '@/test/pitch';
import * as resumes from '@/modules/resumes';
import { mailHash } from './hash';
import { getTrackerPitch, requestSend, runDraft, runSend, runTick, sendDraft } from './index';
import { inTransaction } from './queries';

// Real files, unless a test makes one fail.
vi.mock('@/modules/resumes', async (original) => {
  const real = await original<typeof import('@/modules/resumes')>();
  return { ...real, pitchAttachments: vi.fn(real.pitchAttachments) };
});

let world: OutreachWorld;
const NOW = new Date('2026-12-26T06:00:00Z');
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
afterEach(() => resetPorts());
afterAll(() => closeDb());

const sendRow = async (id: number) =>
  (
    await getPool().query<{
      status: string;
      failure: string | null;
      send_key: string | null;
      send_hash: string | null;
      handed_at: Date | null;
      sent_at: Date | null;
      provider_message_id: string | null;
    }>('SELECT * FROM outreach_messages WHERE id = $1', [id])
  ).rows[0]!;

const sendJobs = async () =>
  (
    await getPool().query<{ message_id: number }>(
      `SELECT (payload->>'messageId')::int AS message_id FROM jobs
       WHERE kind = 'outreach.send' AND status = 'queued' ORDER BY id`,
    )
  ).rows.map((row) => row.message_id);

/** Wraps the world's mailbox so a test can act while the mail is being handed over. */
function mailboxThat(during: (mail: OutboundMail) => Promise<void> | void): {
  keys: string[];
} {
  const keys: string[] = [];
  const port: MailPort = {
    send: async (mail) => {
      keys.push(mail.idempotencyKey);
      const result = await world.mail.send(mail);
      await during(mail);
      return result;
    },
    lookUp: (query) => world.mail.lookUp(query),
    listThreadReplies: (query) => world.mail.listThreadReplies(query),
  };
  overridePorts({ mail: port });
  return { keys };
}

const editEmail = async () => {
  const body = (await getPitch(world.asha, world.pitchId))!.documents!.email.body;
  await saveDocument(world.asha, world.pitchId, 'email', {
    title: S.subject,
    body: body.replace('20 minutes', '25 minutes'),
  });
};

describe('a send that is interrupted', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    await getPool().query('DELETE FROM jobs');
  });

  it('refuses an edit to the pitch while its email is with the mailbox, and records what went', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    let refusal: unknown = null;
    mailboxThat(async () => {
      refusal = await editEmail().then(
        () => null,
        (error: unknown) => error,
      );
    });
    await runSend(messageId, { now: NOW });

    expect(refusal).toMatchObject({ code: 'conflict', message: expect.stringMatching(/sent/) });
    expect(world.mail.sent).toHaveLength(1);
    const row = await sendRow(messageId);
    expect(row.status).toBe('sent');
    expect(row.handed_at).toEqual(NOW);
    const pitch = (await getPitch(world.asha, world.pitchId))!;
    expect(pitch.sentAt).toEqual(NOW);
    // The record is the text that went: the edit never landed.
    expect(pitch.documents!.email.body).toContain('20 minutes');
    expect(world.mail.sent[0]!.bodyText).toContain('20 minutes');
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page).not.toBeNull();
  });

  it('records a mail the mailbox accepted even when the process died before writing it down and the approval no longer stands', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await runSend(messageId, { now: NOW });
    // As if the worker died after the mailbox took the message: nothing after the hand-over
    // was written. The send had been committed to; the result was not.
    await getPool().query('DELETE FROM outreach_events WHERE pitch_id = $1', [world.pitchId]);
    await getPool().query('DELETE FROM outreach_messages WHERE pitch_id = $1 AND step > 0', [
      world.pitchId,
    ]);
    await getPool().query(
      `UPDATE outreach_messages SET status = 'sending', handed_at = NULL, sent_at = NULL,
              provider_message_id = NULL, provider_thread_id = NULL, rfc_message_id = NULL
       WHERE id = $1`,
      [messageId],
    );
    await getPool().query(`UPDATE pitches SET sent_at = NULL, send_locked_at = $2 WHERE id = $1`, [
      world.pitchId,
      NOW,
    ]);
    await getPool().query(
      `UPDATE pitch_outreach SET page_published_at = NULL WHERE pitch_id = $1`,
      [world.pitchId],
    );
    // Before the retry, something that would refuse a fresh send: a recipient asked not to
    // be contacted. The mail has already gone, so the record must say so.
    await addDoNotContact({ kind: 'address', value: RAVI, reason: 'asked not to be contacted' });

    await runSend(messageId, { now: new Date(NOW.getTime() + MINUTE) });

    expect(world.mail.sent).toHaveLength(1);
    const row = await sendRow(messageId);
    expect(row.status).toBe('sent');
    expect(row.failure).toBeNull();
    expect(row.provider_message_id).toBe(world.mail.sent[0]!.messageId);
    expect((await getPitch(world.asha, world.pitchId))!.sentAt).not.toBeNull();
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page).not.toBeNull();
    expect(await eventKinds(world.pitchId)).toEqual([
      'sent',
      'follow_up_planned',
      'follow_up_planned',
    ]);
    expect(await messagesOf(world.pitchId)).toHaveLength(3);
  });

  it('writes down that the mailbox has the message before anything else, so a failure afterwards cannot unsend it', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    // The database refuses the last step (planning follow-ups) once: the mail has gone.
    await getPool().query(
      `ALTER TABLE outreach_events ADD CONSTRAINT test_refuse CHECK (kind <> 'sent') NOT VALID`,
    );
    try {
      await expect(runSend(messageId, { now: NOW })).rejects.toThrow();
    } finally {
      await getPool().query('ALTER TABLE outreach_events DROP CONSTRAINT test_refuse');
    }
    const between = await sendRow(messageId);
    expect(between.status).toBe('sending');
    expect(between.handed_at).toEqual(NOW);
    expect(between.provider_message_id).toBe(world.mail.sent[0]!.messageId);
    // It cannot be marked failed, by the code or by hand.
    await expect(
      getPool().query(`UPDATE outreach_messages SET status = 'failed' WHERE id = $1`, [messageId]),
    ).rejects.toThrow(/handed_is_kept/);
    await expect(editEmail()).rejects.toMatchObject({ code: 'conflict' });

    // Even on its last try the job does not call this "failed".
    await runSend(messageId, { now: new Date(NOW.getTime() + MINUTE), finalAttempt: true });
    expect(world.mail.sent).toHaveLength(1);
    const row = await sendRow(messageId);
    expect(row.status).toBe('sent');
    expect(row.sent_at).toEqual(NOW);
    expect((await getPitch(world.asha, world.pitchId))!.sentAt).toEqual(NOW);
  });

  it('keeps "sending" when the mailbox cannot say whether it took the message, and never calls that a failure', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await getPool().query('DELETE FROM jobs');
    let lose = true;
    const real = world.mail;
    overridePorts({
      mail: {
        send: async (mail) => {
          const result = await real.send(mail);
          if (lose) {
            lose = false;
            throw new MailDeliveryUnknownError();
          }
          return result;
        },
        lookUp: (query) => real.lookUp(query),
        listThreadReplies: (query) => real.listThreadReplies(query),
      },
    });
    await runSend(messageId, { now: NOW, finalAttempt: true });
    const unknown = await sendRow(messageId);
    expect(unknown.status).toBe('sending');
    expect(unknown.failure).toMatch(/could not confirm/i);
    expect(unknown.failure).not.toMatch(/nothing was sent/i);
    expect((await getPitch(world.asha, world.pitchId))!.sentAt).toBeNull();
    await expect(editEmail()).rejects.toMatchObject({ code: 'conflict' });
    // Pressing Send again starts nothing new.
    const again = await requestSend(world.asha, world.pitchId, { now: NOW });
    expect(again.messageId).toBe(messageId);
    expect(await sendJobs()).toEqual([]);

    // The next look asks the mailbox under the same key and finds it.
    await runSend(messageId, { now: new Date(NOW.getTime() + MINUTE) });
    expect(real.sent).toHaveLength(1);
    const row = await sendRow(messageId);
    expect(row.status).toBe('sent');
    expect(row.failure).toBeNull();
  });

  it('gives changed text a new key, so it can never be answered with the result of an earlier send', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    const { keys } = mailboxThat(() => undefined);
    world.mail.failNextSend(new Error('rejected'));
    await runSend(messageId, { now: NOW, finalAttempt: true });
    expect((await sendRow(messageId)).status).toBe('failed');
    // A send the mailbox refused frees the pitch again.
    await editEmail();
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await requestSend(world.asha, world.pitchId, { now: NOW });
    await runSend(messageId, { now: NOW });

    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(new RegExp(`^pitch-${world.pitchId}-step-0-[0-9a-f]{16}$`));
    expect(keys[1]).toMatch(new RegExp(`^pitch-${world.pitchId}-step-0-[0-9a-f]{16}$`));
    expect(keys[1]).not.toBe(keys[0]);
    expect(world.mail.sent).toHaveLength(1);
    expect(world.mail.sent[0]!.bodyText).toContain('25 minutes');
    expect((await messageRow(messageId)).body).toContain('25 minutes');
  });

  it('counts a message that is with the mailbox against the one-a-week rule for everyone else', async () => {
    const other = await addCandidate('other');
    const otherPitch = await draftedPitch(world, other);
    await addRecipients(world, otherPitch, other);
    await getPool().query(
      `INSERT INTO outreach_messages (pitch_id, user_id, kind, step, status, to_email, subject, body,
         approved_at, approved_hash, send_key, send_hash, send_started_at)
       VALUES ($1, $2, 'first', 0, 'sending', $3, 's', 'b', $4, repeat('a', 64), 'k', repeat('b', 64), $4)`,
      [otherPitch, other, PRIYA, new Date(NOW.getTime() - MINUTE)],
    );
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toThrow(/this week/);
  });
});

describe('a message left waiting with no job', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    await getPool().query('DELETE FROM jobs');
  });

  it('queues the send job in the same transaction as the message', async () => {
    await expect(
      inTransaction(async (tx) => {
        await enqueueIn(tx, 'outreach.send', { messageId: 1 });
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');
    expect(await sendJobs()).toEqual([]);

    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    expect(await sendJobs()).toEqual([messageId]);
  });

  it('is queued again by the recurring look, once, and then sent', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    // The job was lost: the web process died, or the worker was killed on the last attempt.
    await getPool().query('DELETE FROM jobs');
    await getPool().query('UPDATE outreach_messages SET updated_at = $2 WHERE id = $1', [
      messageId,
      NOW,
    ]);

    // Not yet: a job may simply be slow.
    await runTick({ now: new Date(NOW.getTime() + 2 * MINUTE) });
    expect(await sendJobs()).toEqual([]);
    await runTick({ now: new Date(NOW.getTime() + 11 * MINUTE) });
    expect(await sendJobs()).toEqual([messageId]);
    await runTick({ now: new Date(NOW.getTime() + 16 * MINUTE) });
    expect(await sendJobs()).toEqual([messageId]);

    await runSend(messageId, { now: new Date(NOW.getTime() + 17 * MINUTE) });
    expect((await sendRow(messageId)).status).toBe('sent');
    expect(world.mail.sent).toHaveLength(1);
  });

  it('is given up on after a day, saying plainly that nothing was sent', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await getPool().query('DELETE FROM jobs');
    await getPool().query('UPDATE outreach_messages SET updated_at = $2 WHERE id = $1', [
      messageId,
      NOW,
    ]);
    const late = new Date(NOW.getTime() + DAY + MINUTE);
    await runTick({ now: late });
    await runSend(messageId, { now: late });
    const row = await sendRow(messageId);
    expect(row.status).toBe('failed');
    expect(row.failure).toMatch(/nothing was sent/i);
    expect(world.mail.sent).toHaveLength(0);
    // The candidate can press Send again.
    await requestSend(world.asha, world.pitchId, { now: late });
    await runSend(messageId, { now: late });
    expect((await sendRow(messageId)).status).toBe('sent');
  });

  it('picks up a send that stopped part-way, without sending twice', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    // The connection dropped before any answer: the mailbox never got it, but we cannot know.
    world.mail.failNextSend(new MailDeliveryUnknownError());
    await expect(runSend(messageId, { now: NOW })).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    expect((await sendRow(messageId)).status).toBe('sending');
    await getPool().query('DELETE FROM jobs');
    await getPool().query('UPDATE outreach_messages SET updated_at = $2 WHERE id = $1', [
      messageId,
      NOW,
    ]);
    await runTick({ now: new Date(NOW.getTime() + 11 * MINUTE) });
    expect(await sendJobs()).toEqual([messageId]);
    await runSend(messageId, { now: new Date(NOW.getTime() + 12 * MINUTE) });
    expect((await sendRow(messageId)).status).toBe('sent');
    expect(world.mail.sent).toHaveLength(1);
  });

  it('re-queues a draft that was left "being drafted" with no job', async () => {
    await sendPitch(world, NOW);
    const followUpId = (await messagesOf(world.pitchId))[1]!.id;
    await getPool().query('DELETE FROM jobs');
    await getPool().query(
      `UPDATE outreach_messages SET status = 'drafting', updated_at = $2 WHERE id = $1`,
      [followUpId, NOW],
    );
    await runTick({ now: new Date(NOW.getTime() + 11 * MINUTE) });
    const { rows } = await getPool().query<{ message_id: number }>(
      `SELECT (payload->>'messageId')::int AS message_id FROM jobs WHERE kind = 'outreach.draft'`,
    );
    expect(rows.map((row) => row.message_id)).toEqual([followUpId]);
  });
});

describe('a follow-up that is about to go', () => {
  const DUE = new Date(NOW.getTime() + FOLLOW_UP_GAP_DAYS * DAY + MINUTE);

  it('looks for a reply first, and does not go if one has arrived since the last look', async () => {
    world = await setUpOutreachWorld();
    await sendPitch(world, NOW);
    const [first, followUp] = await messagesOf(world.pitchId);
    world.llm.script({ paragraphs: [`${S.result} ${S.ask}`] }, claimsFrom(), verdictsFrom());
    await runDraft(followUp!.id, { now: DUE });
    await approveAsShown(world.asha, followUp!.id, { now: DUE });
    await sendDraft(world.asha, followUp!.id, { now: DUE });

    world.mail.simulateReply(first!.provider_thread_id!, {
      from: PRIYA,
      bodyText: 'Thanks, let us talk on Monday.',
      receivedAt: DUE,
    });
    world.llm.script({ category: 'wants_call' });
    await runSend(followUp!.id, { now: DUE });

    expect(world.mail.sent).toHaveLength(1);
    const row = await messageRow(followUp!.id);
    expect(row.failure).toBeNull();
    expect(row.status).toBe('cancelled');
    expect(row.cancel_reason).toBe('reply');
  });
});

describe('the PDFs that go with a pitch', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    await getPool().query('DELETE FROM jobs');
  });

  it('never lets a pitch go without them, and Send works again afterwards', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    vi.mocked(resumes.pitchAttachments).mockRejectedValueOnce(new Error('no font'));
    await runSend(messageId, { now: NOW });
    expect(await sendRow(messageId)).toMatchObject({
      status: 'failed',
      failure: expect.stringMatching(/PDF files, so nothing was sent/),
      send_key: null,
      handed_at: null,
    });
    expect(world.mail.sent).toHaveLength(0);
    await requestSend(world.asha, world.pitchId, { now: NOW });
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent[0]?.attachments).toHaveLength(2);
  });

  it('sends the very same mail on a second try, and nothing when they cannot be made again', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    world.mail.failNextSend(new MailDeliveryUnknownError());
    await expect(runSend(messageId, { now: NOW })).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    const committed = (await sendRow(messageId)).send_hash;

    vi.mocked(resumes.pitchAttachments).mockRejectedValueOnce(new Error('no font'));
    await expect(runSend(messageId, { now: NOW })).rejects.toThrow();
    expect(world.mail.sent).toHaveLength(0);
    expect((await sendRow(messageId)).status).toBe('sending');

    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(1);
    // The fake mailbox adds its own thread to what it keeps; the mail handed over had none.
    expect(mailHash({ ...world.mail.sent[0]!, threadId: undefined })).toBe(committed);
  });

  it('finishes a mail begun when the files were plain text as that same mail', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const approval = await getApprovedPitch(world.asha, world.pitchId);
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    world.mail.failNextSend(new MailDeliveryUnknownError());
    await expect(runSend(messageId, { now: NOW })).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    // As it would have been committed to by the version before this one.
    const [study, resume] = approval!.content.attachments;
    const key = (await sendRow(messageId)).send_key;
    const bytes = (text: string) => new TextEncoder().encode(text);
    const seen: OutboundMail[] = [];
    overridePorts({
      mail: {
        send: async (mail) => {
          seen.push(mail);
          throw new MailDeliveryUnknownError();
        },
        lookUp: (query) => world.mail.lookUp(query),
        listThreadReplies: (query) => world.mail.listThreadReplies(query),
      },
    });
    await expect(runSend(messageId, { now: NOW })).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    const old = {
      ...seen[0]!,
      attachments: [
        {
          filename: 'case-study.md',
          contentType: 'text/markdown',
          content: bytes(`# ${study!.title}\n\n${study!.body}\n`),
        },
        { filename: 'resume.txt', contentType: 'text/plain', content: bytes(`${resume!.body}\n`) },
      ],
    };
    await getPool().query('UPDATE outreach_messages SET send_hash = $2 WHERE id = $1', [
      messageId,
      mailHash(old),
    ]);
    overridePorts({ mail: world.mail });
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(1);
    expect(world.mail.sent[0]).toMatchObject({
      idempotencyKey: key,
      attachments: [{ filename: 'case-study.md' }, { filename: 'resume.txt' }],
    });
  });
});
