import { FakeMail } from '@/adapters/fakes/fake-mail';
import { getPool } from '@/lib/db';
import { approveDraft, requestSend, runSend } from '@/modules/outreach';
import { messageHash } from '@/modules/outreach/hash';
import { loadMessage } from '@/modules/outreach/queries';
import { addRecipient, approvePitch, setSizeTier } from '@/modules/pitch';
import type { Notice } from '@/ports/notify';
import { overridePorts } from '@/ports/registry';
import { draftedPitch, setUpPitchWorld, type PitchWorld } from './pitch';

/** A drafted pitch with four fictional recipients, a mailbox that sends nothing, and notices kept in memory. */
export interface OutreachWorld extends PitchWorld {
  mail: FakeMail;
  notices: Notice[];
  pitchId: number;
}

export const PRIYA = 'priya@tidewater.example';
export const RAVI = 'ravi@tidewater.example';
export const FARAH = 'farah@tidewater.example';
export const CAREERS = 'careers@tidewater.example';

/** Mid-size company: Priya (hiring manager) is To, Ravi (recruiter) CC, then Farah and the careers inbox as follow-ups. */
export async function addRecipients(world: PitchWorld, pitchId: number, userId = world.asha) {
  await setSizeTier(userId, pitchId, 'mid');
  await addRecipient(userId, pitchId, {
    type: 'hiring_manager',
    fullName: 'Priya Example',
    email: PRIYA,
  });
  await addRecipient(userId, pitchId, { type: 'recruiter', fullName: 'Ravi Example', email: RAVI });
  await addRecipient(userId, pitchId, { type: 'founder', fullName: 'Farah Example', email: FARAH });
}

export async function setUpOutreachWorld(): Promise<OutreachWorld> {
  const world = await setUpPitchWorld();
  const mail = new FakeMail();
  const notices: Notice[] = [];
  overridePorts({ mail, notify: { send: async (notice) => void notices.push(notice) } });
  const pitchId = await draftedPitch(world);
  await addRecipients(world, pitchId);
  return { ...world, mail, notices, pitchId };
}

/**
 * Approve, press Send and run the send job. Returns the first message's id. The screen
 * said the pitch would also appear on Rolish, unless `rolishNoticeShown` is false;
 * `sourcesNoticeShown` is the same for the source notes on the page.
 */
export async function sendPitch(
  world: OutreachWorld,
  now = new Date(),
  { rolishNoticeShown = true, sourcesNoticeShown = true } = {},
): Promise<number> {
  await approvePitch(world.asha, world.pitchId, { now });
  const { messageId } = await requestSend(world.asha, world.pitchId, {
    now,
    rolishNoticeShown,
    sourcesNoticeShown,
  });
  await runSend(messageId, { now });
  return messageId;
}

export async function messageRow(id: number) {
  const { rows } = await getPool().query<{
    id: number;
    status: string;
    failure: string | null;
    body: string | null;
    subject: string | null;
    to_email: string;
    cc_email: string | null;
    step: number | null;
    kind: string;
    due_at: Date | null;
    sent_at: Date | null;
    provider_thread_id: string | null;
    approved_hash: string | null;
    cancel_reason: string | null;
    bounced_at: Date | null;
    draft_failure: string | null;
    is_edited: boolean;
  }>('SELECT * FROM outreach_messages WHERE id = $1', [id]);
  return rows[0]!;
}

/** Approve a follow-up or reply exactly as it is stored now, as a fresh page would. */
export async function approveAsShown(
  userId: number,
  messageId: number,
  options: { now?: Date } = {},
): Promise<void> {
  const row = await loadMessage(messageId);
  await approveDraft(userId, messageId, { ...options, seen: row ? messageHash(row) : 'none' });
}

export async function messagesOf(pitchId: number) {
  const { rows } = await getPool().query<{ id: number }>(
    'SELECT id FROM outreach_messages WHERE pitch_id = $1 ORDER BY id',
    [pitchId],
  );
  return Promise.all(rows.map((row) => messageRow(row.id)));
}

export async function eventKinds(pitchId: number): Promise<string[]> {
  const { rows } = await getPool().query<{ kind: string }>(
    'SELECT kind FROM outreach_events WHERE pitch_id = $1 ORDER BY id',
    [pitchId],
  );
  return rows.map((row) => row.kind);
}
