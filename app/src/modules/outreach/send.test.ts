import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { closeDb, getDb, getPool } from '@/lib/db';
import { resetConfig } from '@/lib/config';
import {
  addDoNotContact,
  approvePitch,
  FOLLOW_UP_GAP_DAYS,
  getApprovedPitch,
  getPitch,
  saveDocument,
  setVoiceIntroIncluded,
} from '@/modules/pitch';
import { approvalHash } from '@/modules/pitch/approval';
import { saveVoiceIntro } from '@/modules/profile';
import { getResumeSettings, pitchAttachments, saveResumeSettings } from '@/modules/resumes';
import { MailNotConnectedError } from '@/ports/mail';
import { resetPorts } from '@/ports/registry';
import { fakeAudio } from '@/test/audio';
import {
  addRecipients,
  CAREERS,
  eventKinds,
  FARAH,
  messageRow,
  messagesOf,
  PRIYA,
  RAVI,
  sendPitch,
  setUpOutreachWorld,
  type OutreachWorld,
} from '@/test/outreach';
import { addCandidate, draftedPitch, S } from '@/test/pitch';
import { createTestUser } from '@/test/users';
import { assertMaySend } from './send';
import {
  getTrackerPitch,
  mailState,
  OUTREACH_SENDS_PER_DAY,
  requestSend,
  runSend,
  tooSoonFor,
} from './index';

let world: OutreachWorld;
const NOW = new Date('2026-12-26T06:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
afterEach(() => {
  resetPorts();
  resetConfig();
  delete process.env.MAIL_ADAPTER;
});
afterAll(() => closeDb());

describe('sending an approved pitch', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
  });

  it('sends exactly what was approved, to the approved people, as plain text with the two PDFs', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const approved = (await getApprovedPitch(world.asha, world.pitchId))!;
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    expect(world.mail.sent).toHaveLength(0);
    await runSend(messageId, { now: NOW });

    expect(world.mail.sent).toHaveLength(1);
    const sent = world.mail.sent[0]!;
    expect(sent.accountId).toBe(world.asha);
    expect(sent.to).toEqual([PRIYA]);
    expect(sent.cc).toEqual([RAVI]);
    expect(sent.subject).toBe(approved.content.subject);
    expect(sent.fromName).toBe('Asha Sample');
    // The approved text, whole and unchanged, then one line of ours: the link to the page.
    expect(sent.bodyText.startsWith(approved.content.body)).toBe(true);
    const extra = sent.bodyText.slice(approved.content.body.length);
    expect(extra).toMatch(
      /^\n\nThe case study is also online: http:\/\/localhost:3100\/p\/[A-Za-z0-9_-]{43}$/,
    );
    const files = sent.attachments!;
    expect(files.map((file) => [file.filename, file.contentType])).toEqual([
      ['Asha Sample - Case study.pdf', 'application/pdf'],
      ['Asha Sample - Resume.pdf', 'application/pdf'],
    ]);
    // Made from the approved words and nothing else: the same words make the same bytes.
    const [caseStudy, resume] = approved.content.attachments;
    expect(caseStudy).toMatchObject({ title: S.title, body: expect.stringContaining(S.merchants) });
    const made = await pitchAttachments({
      candidateName: 'Asha Sample',
      caseStudyTitle: caseStudy!.title,
      caseStudyBody: caseStudy!.body,
      resumeBody: resume!.body,
      resumeContact: approved.content.resumeContact,
    });
    // The company can reach them: the sign-in address, as they typed none on the Resume page.
    expect(approved.content.resumeContact).toEqual([
      { kind: 'email', text: expect.stringContaining('@'), href: null },
    ]);
    expect(files.map((file) => sha(file.content))).toEqual(made.map((file) => sha(file.bytes)));

    const row = await messageRow(messageId);
    expect(row).toMatchObject({
      status: 'sent',
      step: 0,
      kind: 'first',
      approved_hash: approved.hash,
    });
    expect(row.body).toBe(sent.bodyText);
    expect(row.sent_at).toEqual(NOW);
    expect((await getPitch(world.asha, world.pitchId))?.sentAt).toEqual(NOW);
    expect(await eventKinds(world.pitchId)).toEqual([
      'sent',
      'follow_up_planned',
      'follow_up_planned',
    ]);
  });

  const changePhone = async (phone: string) => {
    const settings = await getResumeSettings(world.asha);
    await saveResumeSettings(world.asha, {
      ...settings,
      contact: { ...settings.contact, phone },
    });
  };

  it('cancels the approval when how to reach them changes, and sends nothing', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await changePhone('+91 98000 00000');
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(0);
    // Pressing Send again asks for the approval again.
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toThrow();
    const pitch = await getPitch(world.asha, world.pitchId);
    expect(pitch?.approval.approvedAt).toBeNull();
    expect(pitch?.resumeContact).toContain('+91 98000 00000');
  });

  it('keeps the contact line that was sent, whatever is typed later', async () => {
    await sendPitch(world, NOW);
    const before = (await getPitch(world.asha, world.pitchId))?.resumeContact;
    await changePhone('+91 98000 00000');
    expect((await getPitch(world.asha, world.pitchId))?.resumeContact).toEqual(before);
  });

  it('lets an approval from before the contact line stand, for the resume it covered', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { content } = (await getApprovedPitch(world.asha, world.pitchId))!;
    await getPool().query(
      `UPDATE pitches SET approved_contact = NULL, approved_hash = $2 WHERE id = $1`,
      [world.pitchId, approvalHash({ ...content, resumeContact: [] })],
    );
    expect((await getApprovedPitch(world.asha, world.pitchId))?.content.resumeContact).toEqual([]);
  });

  it('puts no image, no HTML and no tracking address in what it sends: the only link is the pitch page', async () => {
    await sendPitch(world, NOW);
    const sent = world.mail.sent[0]!;
    expect(Object.keys(sent)).not.toContain('bodyHtml');
    // A PDF can carry a script or fetch from an address: these have neither.
    for (const file of sent.attachments!) {
      expect(new TextDecoder('latin1').decode(file.content)).not.toMatch(
        /\/(JavaScript|JS|URI|Launch|SubmitForm|EmbeddedFile)\b/,
      );
    }
    expect(sent.bodyText).not.toMatch(/<img|<html|<a\s|src=|\.gif|\.png|pixel|open\?/i);
    const links = sent.bodyText.match(/https?:\/\/\S+/g) ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]).toMatch(/\/p\/[A-Za-z0-9_-]{43}$/);
    // Nothing personal is in the address: no id, name or email.
    expect(links[0]!.split('/p/')[0]).toBe('http://localhost:3100');
  });

  it('plans the remaining recipients as follow-ups, each a gap further on, and sends none of them', async () => {
    await sendPitch(world, NOW);
    const [, second, third] = await messagesOf(world.pitchId);
    expect(second).toMatchObject({
      kind: 'follow_up',
      step: 1,
      status: 'planned',
      to_email: FARAH,
    });
    expect(second!.due_at).toEqual(new Date(NOW.getTime() + FOLLOW_UP_GAP_DAYS * DAY));
    expect(third).toMatchObject({
      kind: 'follow_up',
      step: 2,
      status: 'planned',
      to_email: CAREERS,
    });
    expect(third!.due_at).toEqual(new Date(NOW.getTime() + 2 * FOLLOW_UP_GAP_DAYS * DAY));
    expect(second!.body).toBeNull();
    expect(world.mail.sent).toHaveLength(1);
  });

  it('never sends twice: pressing Send again, or the job running again, changes nothing', async () => {
    const messageId = await sendPitch(world, NOW);
    await runSend(messageId, { now: NOW });
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toThrow(
      /already been sent/,
    );
    expect(world.mail.sent).toHaveLength(1);
    expect(await messagesOf(world.pitchId)).toHaveLength(3);
  });

  it('gives the mailbox the same key every time, so a send that was not recorded is not repeated', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await runSend(messageId, { now: NOW });
    // As if the worker died after the mailbox accepted the message and before we wrote it
    // down: the send had been committed to ("sending"), and nothing after that was recorded.
    await getPool().query(
      `UPDATE outreach_messages SET status = 'sending', handed_at = NULL, sent_at = NULL,
              provider_message_id = NULL, provider_thread_id = NULL WHERE id = $1`,
      [messageId],
    );
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(1);
    // The key names the pitch and step, and holds a fingerprint of the exact mail.
    expect(world.mail.sent[0]!.idempotencyKey).toMatch(
      new RegExp(`^pitch-${world.pitchId}-step-0-[0-9a-f]{16}$`),
    );
    expect((await messageRow(messageId)).status).toBe('sent');
  });

  it('pressing Send twice before the job runs still makes one message', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const first = await requestSend(world.asha, world.pitchId, { now: NOW });
    const again = await requestSend(world.asha, world.pitchId, { now: NOW });
    expect(again.messageId).toBe(first.messageId);
    expect(await messagesOf(world.pitchId)).toHaveLength(1);
  });

  it('refuses a pitch that is not approved', async () => {
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/Approve/),
    });
    expect(await messagesOf(world.pitchId)).toHaveLength(0);
  });

  it('refuses at send time when the approval was cancelled after Send was pressed', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    const body = (await getPitch(world.asha, world.pitchId))!.documents!.email.body;
    await saveDocument(world.asha, world.pitchId, 'email', {
      title: S.subject,
      body: body.replace('20 minutes', '25 minutes'),
    });
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(0);
    const row = await messageRow(messageId);
    expect(row.status).toBe('failed');
    expect(row.failure).toMatch(/approv/i);
    expect((await getPitch(world.asha, world.pitchId))?.sentAt).toBeNull();
    expect(await eventKinds(world.pitchId)).toEqual(['send_failed']);
  });

  it('refuses at send time when the content no longer has the approved fingerprint, even if re-approved', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    const body = (await getPitch(world.asha, world.pitchId))!.documents!.email.body;
    await saveDocument(world.asha, world.pitchId, 'email', {
      title: S.subject,
      body: body.replace('20 minutes', '25 minutes'),
    });
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(0);
    expect((await messageRow(messageId)).status).toBe('failed');
    // Pressing Send again sends the newly approved text.
    const again = await requestSend(world.asha, world.pitchId, { now: NOW });
    expect(again.messageId).toBe(messageId);
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(1);
    expect(world.mail.sent[0]!.bodyText).toContain('25 minutes');
  });

  it('checks the do-not-contact list again at send time', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await addDoNotContact({ kind: 'address', value: RAVI, reason: 'asked not to be contacted' });
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(0);
    const row = await messageRow(messageId);
    expect(row.status).toBe('failed');
    // The pitch's own hand-over refuses first: a listed recipient cancels the approval.
    expect(row.failure).toMatch(/do-not-contact|Approve this pitch/);
  });

  it('checks the one-a-week-per-recipient rule again at send time, across candidates, without saying who else wrote', async () => {
    // Someone else's pitch reached Priya two days ago.
    const other = await addCandidate('other');
    const otherPitch = await draftedPitch(world, other);
    await addRecipients(world, otherPitch, other);
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO outreach_messages (pitch_id, user_id, kind, step, status, to_email, subject, body,
         approved_at, approved_hash, sent_at, provider_message_id, provider_thread_id)
       VALUES ($1, $2, 'first', 0, 'sent', $3, 's', 'b', $4, repeat('a', 64), $4, 'm', 't') RETURNING id`,
      [otherPitch, other, PRIYA, new Date(NOW.getTime() - 2 * DAY)],
    );
    expect(rows).toHaveLength(1);

    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toThrow(
      /already had a pitch through Rolish this week/,
    );
    // And at the job, if it was queued before the other message went.
    await getPool().query('UPDATE outreach_messages SET sent_at = $2 WHERE id = $1', [
      rows[0]!.id,
      new Date(NOW.getTime() - 8 * DAY),
    ]);
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    await getPool().query('UPDATE outreach_messages SET sent_at = $2 WHERE id = $1', [
      rows[0]!.id,
      new Date(NOW.getTime() - 2 * DAY),
    ]);
    await runSend(messageId, { now: NOW });
    expect(world.mail.sent).toHaveLength(0);
    const row = await messageRow(messageId);
    expect(row.failure).toMatch(/this week/);
    expect(row.failure).not.toMatch(/other@|Asha/);
  });

  it('does not let a "+tag" get an address past the do-not-contact list or the one-a-week rule', async () => {
    const { addDoNotContact, isDoNotContact } = await import('@/modules/pitch');
    await addDoNotContact({ kind: 'address', value: 'farah@elsewhere.example', reason: 'asked' });
    expect(await isDoNotContact('farah+1@elsewhere.example')).toBe(true);
    expect(await isDoNotContact('Farah+jobs@Elsewhere.example')).toBe(true);
    expect(await isDoNotContact('farahh@elsewhere.example')).toBe(false);

    // Someone else's pitch reached "priya+x@" two days ago: the same person.
    const other = await addCandidate('other');
    const otherPitch = await draftedPitch(world, other);
    await getPool().query(
      `INSERT INTO outreach_messages (pitch_id, user_id, kind, step, status, to_email, subject, body,
         approved_at, approved_hash, sent_at, provider_message_id, provider_thread_id)
       VALUES ($1, $2, 'first', 0, 'sent', $3, 's', 'b', $4, repeat('a', 64), $4, 'm', 't')`,
      [otherPitch, other, PRIYA.replace('@', '+x@'), new Date(NOW.getTime() - 2 * DAY)],
    );
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toThrow(/this week/);
    // Known before anything is pressed, and only for the address that had one.
    const mine = { userId: world.asha, pitchId: world.pitchId };
    expect(await tooSoonFor(mine, [PRIYA], { now: NOW })).toMatchObject({
      why: 'person',
      from: new Date(NOW.getTime() + 5 * DAY),
      text: expect.stringMatching(/this week.* from 31 Dec/),
    });
    expect(await tooSoonFor(mine, ['nobody@tidewater.example'], { now: NOW })).toBeNull();
  });

  it('lets many candidates write to a careers inbox, each once a week and ten a day in all', async () => {
    const mine = { userId: world.asha, pitchId: world.pitchId };
    const reached = async (userId: number, pitchId: number, daysAgo: number) =>
      getPool().query(
        `INSERT INTO outreach_messages (pitch_id, user_id, kind, step, status, to_email, subject, body,
           approved_at, approved_hash, sent_at, provider_message_id, provider_thread_id)
         VALUES ($1, $2, 'first', 0, 'sent', $3, 's', 'b', $4, repeat('a', 64), $4, 'm', 't')`,
        [pitchId, userId, CAREERS, new Date(NOW.getTime() - daysAgo * DAY)],
      );
    const other = await addCandidate('other');
    const otherPitch = await draftedPitch(world, other);
    await reached(other, otherPitch, 1.5);
    // Another candidate's pitch does not close it for this one.
    expect(await tooSoonFor(mine, [CAREERS], { now: NOW })).toBeNull();
    // It does for the same candidate, with another pitch.
    expect(await tooSoonFor({ userId: other, pitchId: 0 }, [CAREERS], { now: NOW })).toMatchObject({
      why: 'you',
      from: new Date(NOW.getTime() + 5.5 * DAY),
    });
  });

  it('gives the last free place of a careers inbox to one of two sends at the same moment', async () => {
    const people: { userId: number; pitchId: number }[] = [];
    for (let n = 0; n < 11; n += 1) {
      const userId = await createTestUser(`candidate${n}`);
      const { rows } = await getPool().query<{ id: number }>(
        `INSERT INTO pitches (user_id, role_id, company_id, status, stage)
         SELECT $1, role_id, company_id, 'drafting', 'queued' FROM pitches WHERE id = $2
         RETURNING id`,
        [userId, world.pitchId],
      );
      people.push({ userId, pitchId: rows[0]!.id });
    }
    const send = ({ userId, pitchId }: { userId: number; pitchId: number }) =>
      getDb().transaction(async (tx) => {
        const target = { userId, pitchId, kind: 'first' as const, toEmail: CAREERS, ccEmail: null };
        await assertMaySend(tx, target, NOW);
        await tx.execute(sql`
          INSERT INTO outreach_messages (pitch_id, user_id, kind, step, status, to_email, subject,
            body, approved_at, approved_hash, sent_at, provider_message_id, provider_thread_id)
          VALUES (${pitchId}, ${userId}, 'first', 0, 'sent', ${CAREERS}, 's', 'b',
            ${NOW.toISOString()}, repeat('a', 64), ${NOW.toISOString()}, 'm', 't')`);
      });
    for (const person of people.slice(0, 9)) await send(person);
    const race = await Promise.allSettled(people.slice(9).map(send));
    expect(race.map((item) => item.status).sort()).toEqual(['fulfilled', 'rejected']);
    const mine = { userId: world.asha, pitchId: world.pitchId };
    expect(await tooSoonFor(mine, [CAREERS], { now: NOW })).toMatchObject({
      why: 'full',
      from: new Date(NOW.getTime() + DAY),
    });
    // The day after, there is room again.
    expect(
      await tooSoonFor(mine, [CAREERS], { now: new Date(NOW.getTime() + DAY + 1000) }),
    ).toBeNull();
  });

  it('treats an address it cannot read as one it may not write to', async () => {
    const { addDoNotContact, isDoNotContact } = await import('@/modules/pitch');
    await addDoNotContact({ kind: 'domain', value: 'elsewhere.example', reason: 'asked' });
    // The list is asked about the domain even when the name part is unusual.
    expect(await isDoNotContact("o'brien@elsewhere.example")).toBe(true);
    expect(await isDoNotContact('someone@mail.elsewhere.example')).toBe(true);
    // No domain to check at all: refused rather than waved through.
    for (const bad of [
      '',
      'not an address',
      'name@',
      '@',
      'a@b',
      'x@elsewhere.example\nBcc: y@z.example',
    ]) {
      expect(await isDoNotContact(bad), bad).toBe(true);
    }
    expect(await isDoNotContact("o'brien@fine.example")).toBe(false);
  });

  it('holds each candidate to a daily number of sends', async () => {
    await getPool().query(
      `INSERT INTO outreach_messages (pitch_id, user_id, kind, status, to_email, subject, body,
         approved_at, approved_hash, sent_at, provider_message_id, provider_thread_id)
       SELECT $1, $2, 'reply', 'sent', 'someone@example.org', 's', 'b', $3, repeat('a', 64), $3, 'm' || n, 't'
       FROM generate_series(1, $4) AS n`,
      [world.pitchId, world.asha, new Date(NOW.getTime() - 60_000), OUTREACH_SENDS_PER_DAY],
    );
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toMatchObject({
      code: 'rate_limited',
    });
    expect(OUTREACH_SENDS_PER_DAY).toBeLessThanOrEqual(50);
  });

  it('does nothing for another person’s pitch', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const other = await addCandidate('other');
    await expect(requestSend(other, world.pitchId, { now: NOW })).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await messagesOf(world.pitchId)).toHaveLength(0);
    expect(world.mail.sent).toHaveLength(0);
  });

  it('tries again when the mailbox fails, and gives up with a plain message on the last try', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    world.mail.failNextSend(new Error('socket hang up'));
    await expect(runSend(messageId, { now: NOW })).rejects.toThrow('socket hang up');
    expect((await messageRow(messageId)).status).toBe('queued');
    world.mail.failNextSend(new Error('socket hang up'));
    await runSend(messageId, { now: NOW, finalAttempt: true });
    const row = await messageRow(messageId);
    expect(row.status).toBe('failed');
    expect(row.failure).toMatch(/did not accept/);
    expect(row.failure).not.toMatch(/socket/);
    // The candidate can press Send again.
    await requestSend(world.asha, world.pitchId, { now: NOW });
    await runSend(messageId, { now: NOW });
    expect((await messageRow(messageId)).status).toBe('sent');
  });

  it('shows the candidate a send that is waiting, and one that failed, before anything has gone', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    expect((await getTrackerPitch(world.asha, world.pitchId))?.first).toBeNull();
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    expect((await getTrackerPitch(world.asha, world.pitchId))?.first?.status).toBe('queued');
    world.mail.failNextSend(new Error('socket hang up'));
    await runSend(messageId, { now: NOW, finalAttempt: true });
    const view = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(view.sentAt).toBeNull();
    expect(view.first).toMatchObject({ status: 'failed' });
    expect(view.first?.failure).toMatch(/did not accept/);
    // Nothing went, so there is no page, no follow-up and no timeline to show.
    expect(view.page).toBeNull();
    expect(view.followUps).toEqual([]);
  });

  it('says the mailbox is not connected rather than retrying', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    const { messageId } = await requestSend(world.asha, world.pitchId, { now: NOW });
    world.mail.failNextSend(new MailNotConnectedError());
    await runSend(messageId, { now: NOW });
    expect((await messageRow(messageId)).failure).toMatch(/not connected/);
  });

  it('includes the voice intro on the page only when it was approved with the pitch', async () => {
    await saveVoiceIntro(world.asha, {
      bytes: fakeAudio('webm'),
      contentType: 'audio/webm',
      durationSeconds: 30,
    });
    await setVoiceIntroIncluded(world.asha, world.pitchId, true);
    await sendPitch(world, NOW);
    const { rows } = await getPool().query<{ voice_intro_id: number | null }>(
      'SELECT voice_intro_id FROM pitch_outreach WHERE pitch_id = $1',
      [world.pitchId],
    );
    expect(rows[0]!.voice_intro_id).not.toBeNull();
  });
});

describe('whether sending is available', () => {
  it('is ready with the development mailbox, and off when mail is off', async () => {
    // Gmail's own states are tested in mailbox.test.ts.
    process.env.MAIL_ADAPTER = 'dev';
    resetConfig();
    expect(await mailState(1)).toEqual({ state: 'ready', address: null });
    process.env.MAIL_ADAPTER = 'off';
    resetConfig();
    expect(await mailState(1)).toEqual({ state: 'off', address: null });
  });

  it('refuses Send when mail is off', async () => {
    world = await setUpOutreachWorld();
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    process.env.MAIL_ADAPTER = 'off';
    resetConfig();
    await expect(requestSend(world.asha, world.pitchId, { now: NOW })).rejects.toThrow(
      /switched off/,
    );
  });
});
