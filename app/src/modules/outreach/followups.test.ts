import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { FOLLOW_UP_GAP_DAYS } from '@/modules/pitch';
import { LlmError } from '@/ports/llm';
import { resetPorts } from '@/ports/registry';
import {
  approveAsShown,
  eventKinds,
  FARAH,
  messageRow,
  messagesOf,
  type OutreachWorld,
  sendPitch,
  setUpOutreachWorld,
} from '@/test/outreach';
import { addCandidate, claimsFrom, S, verdictsFrom } from '@/test/pitch';
import {
  approveDraft,
  cancelFollowUps,
  discardDraft,
  getTrackerPitch,
  requestDraft,
  runDraft,
  runSend,
  runTick,
  saveDraft,
  sendDraft,
} from './index';

let world: OutreachWorld;
let followUpId: number;
const NOW = new Date('2026-12-26T06:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const DUE = new Date(NOW.getTime() + FOLLOW_UP_GAP_DAYS * DAY + 60_000);
afterEach(() => resetPorts());
afterAll(() => closeDb());

const jobs = async () =>
  (
    await getPool().query<{ kind: string; payload: Record<string, unknown> }>(
      `SELECT kind, payload FROM jobs WHERE status = 'queued' ORDER BY id`,
    )
  ).rows;

const draftJobs = async () =>
  (await jobs()).filter((job) => job.kind === 'outreach.draft').map((job) => job.payload.messageId);

const scriptDraft = () =>
  world.llm.script({ paragraphs: [`${S.result} ${S.ask}`] }, claimsFrom(), verdictsFrom());

async function drafted() {
  scriptDraft();
  await runTick({ now: DUE });
  await runDraft(followUpId, { now: DUE });
}

describe('follow-ups', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    await sendPitch(world, NOW);
    followUpId = (await messagesOf(world.pitchId))[1]!.id;
    await getPool().query('DELETE FROM jobs');
  });

  it('are left alone until they are due', async () => {
    await runTick({ now: new Date(DUE.getTime() - DAY) });
    expect((await jobs()).filter((job) => job.kind === 'outreach.draft')).toHaveLength(0);
    expect((await messageRow(followUpId)).status).toBe('planned');
  });

  it('are drafted when due, through the same check as the pitch, and the candidate is told', async () => {
    await runTick({ now: DUE });
    expect((await jobs()).filter((job) => job.kind === 'outreach.draft')).toEqual([
      { kind: 'outreach.draft', payload: { messageId: followUpId } },
    ]);
    // A second tick does not queue it twice.
    await runTick({ now: DUE });
    expect((await jobs()).filter((job) => job.kind === 'outreach.draft')).toHaveLength(1);

    scriptDraft();
    await runDraft(followUpId, { now: DUE });
    const row = await messageRow(followUpId);
    expect(row.status).toBe('needs_approval');
    expect(row.subject).toBe(S.subject);
    expect(row.body).toMatch(/^Hi Farah,\n\n/);
    expect(row.body).toContain(`${S.result} ${S.ask}`);
    expect(row.body).toMatch(/\/p\/[A-Za-z0-9_-]{43}\n\nAsha Sample$/);
    expect(row.approved_hash).toBeNull();
    // Nothing went out, and the candidate got a notice that names nobody.
    expect(world.mail.sent).toHaveLength(1);
    expect(world.notices).toHaveLength(1);
    expect(world.notices[0]).toMatchObject({ channel: 'email', to: 'asha@example.test' });
    expect(world.notices[0]!.subject).toMatch(/follow-up draft is ready/i);
    expect(`${world.notices[0]!.subject} ${world.notices[0]!.body}`).not.toMatch(/Farah|farah@/);
    expect(await eventKinds(world.pitchId)).toContain('follow_up_drafted');

    const view = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(view.followUps[0]!.evidence).toEqual([
      expect.objectContaining({
        sentence: S.result,
        quote: 'Cut checkout drop-off from 31% to 22% in two quarters.',
      }),
    ]);
    // The AI was given the earlier email as data, and no recipient name or address.
    const write = world.llm.requests.find((item) => item.task === 'outreach.follow_up')!;
    expect(write.prompt).not.toMatch(/Farah|farah@|Priya/);
    expect(write.data?.some((part) => part.label === 'earlier_email')).toBe(true);
  });

  it('gives the AI the earlier email’s paragraphs only: no recipient name, no candidate name, no page link', async () => {
    // The earlier email as it went: greeting by name, the paragraphs, the name, the link.
    await getPool().query(
      `UPDATE outreach_messages SET body = regexp_replace(body, '^Hello,', 'Hi Priya,')
        WHERE pitch_id = $1 AND step = 0`,
      [world.pitchId],
    );
    const first = (await messagesOf(world.pitchId))[0]!;
    expect(first.body).toMatch(/^Hi Priya,\n/);
    expect(first.body).toMatch(/\nAsha Sample\n/);
    const token = /\/p\/([A-Za-z0-9_-]{20,})/.exec(first.body!)![1]!;

    scriptDraft();
    await runDraft(followUpId, { now: DUE });
    const write = world.llm.requests.find((item) => item.task === 'outreach.follow_up')!;
    const earlier = write.data!.find((part) => part.label === 'earlier_email')!.text;
    // The substance is there, so the follow-up need not repeat it.
    expect(earlier).toContain(S.result);
    expect(earlier).toContain(S.ask);
    // The program adds these afterwards; the AI is never shown them.
    expect(earlier).not.toMatch(/Priya/);
    expect(earlier).not.toMatch(/^Hi |^Hello,/m);
    expect(earlier).not.toMatch(/^Asha Sample$/m);
    const everything = JSON.stringify([write.system, write.prompt, write.data]);
    expect(everything).not.toContain(token);
    expect(everything).not.toContain('/p/');
    expect(everything).not.toMatch(/Priya|Ravi Example|Farah|@tidewater/);
  });

  it('drops a sentence the check cannot back, and fails the draft rather than keep an invented claim', async () => {
    const invented = 'I won a national product award in 2024.';
    world.llm.script(
      { paragraphs: [invented] },
      claimsFrom({ [invented]: 'won a national product award' }),
    );
    await runDraft(followUpId, { now: DUE });
    const row = await messageRow(followUpId);
    expect(row.status).toBe('planned');
    expect(row.body).toBeNull();
    expect(row.draft_failure).toBeTruthy();
    expect(row.due_at!.getTime()).toBeGreaterThan(DUE.getTime());
    expect(world.notices).toHaveLength(0);
  });

  it('stops drafting a follow-up by itself after three failed tries, and leaves it for the candidate to write', async () => {
    const invented = 'I won a national product award in 2024.';
    let at = DUE;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await runTick({ now: at });
      expect(await draftJobs()).toEqual([followUpId]);
      await getPool().query('DELETE FROM jobs');
      world.llm.script(
        { paragraphs: [invented] },
        claimsFrom({ [invented]: 'won a national product award' }),
      );
      await runDraft(followUpId, { now: at });
      at = new Date(at.getTime() + 25 * 60 * 60 * 1000);
    }
    const row = await messageRow(followUpId);
    expect(row.status).toBe('planned');
    expect(row.due_at).toBeNull();
    expect(row.draft_failure).toMatch(/write it yourself/i);
    // No more automatic tries, however long it waits.
    await runTick({ now: new Date(at.getTime() + 30 * DAY) });
    // (The pitch's other follow-up comes due in that time; this one is not tried again.)
    expect(await draftJobs()).not.toContain(followUpId);
    // The candidate can still ask for a draft, or write it.
    scriptDraft();
    await requestDraft(world.asha, followUpId);
    await runDraft(followUpId, { now: at });
    expect((await messageRow(followUpId)).status).toBe('needs_approval');
  });

  it('retries an AI outage, and on the last try leaves the follow-up planned with a reason', async () => {
    world.llm.scriptError(new LlmError('unavailable', 'down'));
    await expect(runDraft(followUpId, { now: DUE })).rejects.toBeInstanceOf(LlmError);
    expect((await messageRow(followUpId)).status).toBe('drafting');
    world.llm.scriptError(new LlmError('unavailable', 'down'));
    await runDraft(followUpId, { now: DUE, finalAttempt: true });
    const row = await messageRow(followUpId);
    expect(row.status).toBe('planned');
    expect(row.draft_failure).toMatch(/write it yourself/i);
  });

  it('is never sent automatically: it needs its own approval and then Send', async () => {
    await drafted();
    await expect(sendDraft(world.asha, followUpId, { now: DUE })).rejects.toThrow(/Approve/);
    await runSend(followUpId, { now: DUE });
    expect(world.mail.sent).toHaveLength(1);

    await approveAsShown(world.asha, followUpId, { now: DUE });
    expect((await messageRow(followUpId)).status).toBe('approved');
    expect(world.mail.sent).toHaveLength(1);

    await sendDraft(world.asha, followUpId, { now: DUE });
    expect(await jobs()).toContainEqual({
      kind: 'outreach.send',
      payload: { messageId: followUpId },
    });
    await runSend(followUpId, { now: DUE });
    await runSend(followUpId, { now: DUE });
    expect(world.mail.sent).toHaveLength(2);
    const sent = world.mail.sent[1]!;
    const row = await messageRow(followUpId);
    expect(sent.to).toEqual([FARAH]);
    expect(sent.cc).toEqual([]);
    expect(sent.bodyText).toBe(row.body);
    expect(sent.idempotencyKey).toMatch(new RegExp(`^pitch-${world.pitchId}-step-1-[0-9a-f]{16}$`));
    // A different person: a new conversation, not the first one's thread.
    expect(row.provider_thread_id).not.toBe(
      (await messagesOf(world.pitchId))[0]!.provider_thread_id,
    );
    expect(sent.inReplyTo).toBeUndefined();
    expect(row.status).toBe('sent');
    expect(await eventKinds(world.pitchId)).toEqual(
      expect.arrayContaining(['follow_up_approved', 'follow_up_sent']),
    );
  });

  it('cancels the approval when the text is edited, and marks the edit as not re-checked', async () => {
    await drafted();
    await approveAsShown(world.asha, followUpId, { now: DUE });
    const before = await messageRow(followUpId);
    await saveDraft(world.asha, followUpId, {
      subject: before.subject!,
      body: `${before.body}\nP.S. I can also share a deck.`,
    });
    const row = await messageRow(followUpId);
    expect(row).toMatchObject({ status: 'needs_approval', approved_hash: null, is_edited: true });
    await expect(sendDraft(world.asha, followUpId, { now: DUE })).rejects.toThrow(/Approve/);
  });

  it('is not sent if the stored text stops matching what was approved', async () => {
    await drafted();
    await approveAsShown(world.asha, followUpId, { now: DUE });
    await sendDraft(world.asha, followUpId, { now: DUE });
    await getPool().query(`UPDATE outreach_messages SET body = body || ' tampered' WHERE id = $1`, [
      followUpId,
    ]);
    await runSend(followUpId, { now: DUE });
    expect(world.mail.sent).toHaveLength(1);
    expect((await messageRow(followUpId)).status).toBe('failed');
  });

  it('lets the candidate write one themself, draft one early, skip one, or cancel them all', async () => {
    await saveDraft(world.asha, followUpId, {
      subject: 'A short note',
      body: 'Hello Farah,\n\nA note.',
    });
    expect(await messageRow(followUpId)).toMatchObject({
      status: 'needs_approval',
      is_edited: true,
    });
    await discardDraft(world.asha, followUpId);
    expect((await messageRow(followUpId)).status).toBe('skipped');
    await expect(approveAsShown(world.asha, followUpId, { now: DUE })).rejects.toMatchObject({
      code: 'conflict',
    });

    const third = (await messagesOf(world.pitchId))[2]!.id;
    await requestDraft(world.asha, third);
    expect((await messageRow(third)).status).toBe('drafting');
    expect(await jobs()).toContainEqual({ kind: 'outreach.draft', payload: { messageId: third } });

    expect(await cancelFollowUps(world.asha, world.pitchId)).toBe(1);
    expect(await messageRow(third)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'candidate',
    });
    // A draft job that was already queued does nothing now.
    scriptDraft();
    await runDraft(third, { now: DUE });
    expect((await messageRow(third)).status).toBe('cancelled');
    expect(world.llm.requests.filter((item) => item.task === 'outreach.follow_up')).toHaveLength(0);
  });

  it('approves only the recipient, CC, subject and text that were on the screen', async () => {
    await drafted();
    const shown = (await getTrackerPitch(world.asha, world.pitchId))!.followUps[0]!;
    const { fingerprint: seen } = shown;
    const original = await messageRow(followUpId);
    for (const [column, changed] of [
      ['to_email', 'someone.else@tidewater.example'],
      ['cc_email', 'watcher@tidewater.example'],
      ['subject', 'Another subject'],
      ['body', 'Another text.'],
    ] as const) {
      const set = (value: string | null) =>
        getPool().query(`UPDATE outreach_messages SET ${column} = $1 WHERE id = $2`, [
          value,
          followUpId,
        ]);
      await set(changed);
      await expect(
        approveDraft(world.asha, followUpId, { now: DUE, seen }),
        column,
      ).rejects.toMatchObject({ code: 'conflict' });
      await set(original[column]);
    }
    expect((await messageRow(followUpId)).status).toBe('needs_approval');
    await approveDraft(world.asha, followUpId, { now: DUE, seen });
    expect((await messageRow(followUpId)).status).toBe('approved');
  });

  it('does nothing for another person’s follow-up', async () => {
    await drafted();
    const other = await addCandidate('other');
    for (const attempt of [
      () => saveDraft(other, followUpId, { subject: 'x', body: 'y' }),
      () => approveAsShown(other, followUpId, { now: DUE }),
      () => sendDraft(other, followUpId, { now: DUE }),
      () => discardDraft(other, followUpId),
      () => requestDraft(other, followUpId),
      () => cancelFollowUps(other, world.pitchId),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'not_found' });
    }
    expect((await messageRow(followUpId)).status).toBe('needs_approval');
    expect(await getTrackerPitch(other, world.pitchId)).toBeNull();
  });
});
