import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { FOLLOW_UP_GAP_DAYS, removeRecipient } from '@/modules/pitch';
import { resetPorts } from '@/ports/registry';
import {
  approveAsShown,
  CAREERS,
  FARAH,
  messageRow,
  messagesOf,
  type OutreachWorld,
  PRIYA,
  sendPitch,
  setUpOutreachWorld,
} from '@/test/outreach';
import { claimsFrom, S, verdictsFrom } from '@/test/pitch';
import {
  checkReplies,
  getConversation,
  getTrackerPitch,
  setReplyCategory,
  runDraft,
  runSend,
  runTick,
  saveDraft,
  sendDraft,
} from './index';

let world: OutreachWorld;
const NOW = new Date('2026-12-26T06:00:00Z');
const LATER = new Date('2026-12-26T07:00:00Z');
const DUE = new Date(NOW.getTime() + FOLLOW_UP_GAP_DAYS * 24 * 60 * 60 * 1000 + 60_000);
afterEach(() => resetPorts());
afterAll(() => closeDb());

/** Leave only these on the pitch. */
async function keepOnly(...emails: string[]) {
  const { rows } = await getPool().query<{ id: number; email: string }>(
    'SELECT id, email FROM pitch_recipients WHERE pitch_id = $1 AND deleted_at IS NULL',
    [world.pitchId],
  );
  for (const row of rows) {
    if (!emails.includes(row.email)) await removeRecipient(world.asha, world.pitchId, row.id);
  }
}
const followUps = async () =>
  (await messagesOf(world.pitchId)).filter((row) => row.kind === 'follow_up');

beforeEach(async () => {
  world = await setUpOutreachWorld();
});

describe('when nobody else is planned', () => {
  it('one follow-up is planned to the person who had the email, and never a second', async () => {
    await keepOnly(PRIYA);
    await sendPitch(world, NOW);
    const planned = await followUps();
    expect(planned).toHaveLength(1);
    expect(planned[0]).toMatchObject({ to_email: PRIYA, cc_email: null, status: 'planned' });
    const first = (await messagesOf(world.pitchId))[0]!;
    expect(planned[0]!.due_at!.getTime() - first.sent_at!.getTime()).toBe(
      FOLLOW_UP_GAP_DAYS * 24 * 60 * 60 * 1000,
    );
  });

  it('it is drafted as a second email, and goes in the same thread after approval', async () => {
    await keepOnly(PRIYA);
    await sendPitch(world, NOW);
    const [planned] = await followUps();
    await getPool().query('DELETE FROM jobs');
    world.llm.script({ paragraphs: [`${S.result} ${S.ask}`] }, claimsFrom(), verdictsFrom());
    await runTick({ now: DUE });
    await runDraft(planned!.id, { now: DUE });
    const drafted = await messageRow(planned!.id);
    expect(drafted).toMatchObject({ status: 'needs_approval', subject: `Re: ${S.subject}` });
    expect(drafted.body).toMatch(/^Hi Priya,/);
    const asked = world.llm.requests.find((item) => item.task === 'outreach.follow_up')!;
    expect(asked.prompt).toContain('the same person');
    expect(asked.prompt).not.toMatch(/different person|someone else|Priya/);
    expect(world.mail.sent).toHaveLength(1);

    await approveAsShown(world.asha, planned!.id, { now: DUE });
    await sendDraft(world.asha, planned!.id, { now: DUE });
    await runSend(planned!.id, { now: DUE });
    const second = world.mail.sent[1];
    const sent = await messageRow(planned!.id);
    expect(sent.status).toBe('sent');
    expect(second!.to).toEqual([PRIYA]);
    expect(second!.threadId).toBe((await messagesOf(world.pitchId))[0]!.provider_thread_id);
    expect(second!.inReplyTo).toBeTruthy();
    expect(await followUps()).toHaveLength(1);
  });

  it('keeps the subject of the thread, whatever is typed', async () => {
    await keepOnly(PRIYA);
    await sendPitch(world, NOW);
    const [planned] = await followUps();
    await saveDraft(world.asha, planned!.id, { subject: 'Hello again', body: 'A short note.' });
    expect((await messageRow(planned!.id)).subject).toBe(`Re: ${S.subject}`);
    const view = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(view.followUps[0]!.again).toEqual({ subject: `Re: ${S.subject}` });
  });

  it('is cancelled when the address turns out not to work, and stands again if it does', async () => {
    await keepOnly(PRIYA);
    await sendPitch(world, NOW);
    const first = (await messagesOf(world.pitchId))[0]!;
    world.mail.simulateReply(first.provider_thread_id!, {
      from: 'mailer-daemon@tidewater.example',
      bodyText: 'Address not found.',
      receivedAt: LATER,
      isBounce: true,
    });
    await checkReplies(world.pitchId, { now: LATER });
    expect((await followUps())[0]!.status).toBe('cancelled');
    // Nothing is drafted for an address that sent the first one back.
    await getPool().query('DELETE FROM jobs');
    await runTick({ now: DUE });
    expect(
      (await getPool().query(`SELECT 1 FROM jobs WHERE kind = 'outreach.draft'`)).rowCount,
    ).toBe(0);
    const { rows } = await getPool().query<{ id: number }>('SELECT id FROM outreach_replies');
    await setReplyCategory(world.asha, rows[0]!.id, 'auto_reply');
    expect((await followUps())[0]!.status).toBe('planned');
  });
});

it('a shared inbox is not written to twice', async () => {
  await keepOnly(CAREERS);
  const { rows } = await getPool().query<{ email: string }>(
    'SELECT email FROM pitch_recipients WHERE pitch_id = $1 AND deleted_at IS NULL',
    [world.pitchId],
  );
  expect(rows.map((row) => row.email)).toEqual([CAREERS]);
  await sendPitch(world, NOW);
  expect(await followUps()).toHaveLength(0);
});

it('other people who are planned come first, and nothing is added for them', async () => {
  await sendPitch(world, NOW);
  expect((await followUps()).map((row) => row.to_email)).toEqual([FARAH, CAREERS]);
});
