import type { DbOrTx } from '@/lib/db';
import {
  greetingLine,
  isDoNotContact,
  isSendableAddress,
  mayPitchTo,
  withGreeting,
} from '@/modules/pitch';
import { isSecondEmail } from './second-email';
import { PENDING_STATUSES } from './types';
import {
  hasBouncedFor,
  insertEvent,
  listMessages,
  listReplies,
  loadOutreach,
  updateMessage,
  type MessageRow,
} from './queries';

/**
 * When an address does not work. The email that came back is made ready for the next person
 * already planned on the pitch: the same words with the greeting changed, waiting for the
 * candidate to read, approve and send. Nobody new is looked up and nothing is sent.
 */

const mentions = (text: string, address: string) =>
  text.toLowerCase().includes(address.toLowerCase());

/** Whether the notice says that only the copy failed: then the main recipient has the email. */
export function onlyCopyFailed(
  message: Pick<MessageRow, 'toEmail' | 'ccEmail'>,
  notice: string,
): boolean {
  return (
    message.ccEmail !== null &&
    mentions(notice, message.ccEmail) &&
    !mentions(notice, message.toEmail)
  );
}

/** Back to a plan with nothing written. */
export const UNWRITTEN = {
  status: 'planned',
  subject: null,
  body: null,
  evidence: [],
  isEdited: false,
  approvedAt: null,
  approvedHash: null,
  replacesMessageId: null,
  carriesFiles: false,
} satisfies Partial<MessageRow>;

/** Someone is being written to already, or is waiting for the candidate's approval. */
const UNDER_WAY: MessageRow['status'][] = [
  'drafting',
  'needs_approval',
  'approved',
  'queued',
  'sending',
  'failed',
];

async function nextInLine(tx: DbOrTx, messages: MessageRow[]): Promise<MessageRow | null> {
  const followUps = messages
    .filter((row) => row.kind === 'follow_up')
    .sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
  if (followUps.some((row) => UNDER_WAY.includes(row.status))) return null;
  for (const row of followUps) {
    if (row.status !== 'planned' || !isSendableAddress(row.toEmail)) continue;
    if (await isDoNotContact(row.toEmail)) continue;
    if (await hasBouncedFor(tx, row.userId, row.toEmail)) continue;
    return row;
  }
  return null;
}

/**
 * Bring a pitch in line with whether this message bounced. Returns true when an email was
 * made ready for somebody else.
 */
export async function applyBounce(
  tx: DbOrTx,
  pitchId: number,
  messageId: number,
  now: Date,
): Promise<boolean> {
  const messages = await listMessages(pitchId, tx);
  const message = messages.find((row) => row.id === messageId);
  if (!message) return false;
  const isBounced = (await listReplies(pitchId, tx)).some(
    (reply) =>
      reply.messageId === messageId &&
      reply.category === 'bounce' &&
      !onlyCopyFailed(message, reply.body),
  );
  await updateMessage(tx, messageId, { bouncedAt: isBounced ? now : null });
  // A second email to the same address has nowhere to go: it waits only while the first arrived.
  const second = messages.find((row) => isSecondEmail(row, message));
  if (second && isBounced && [...PENDING_STATUSES, 'queued'].includes(second.status)) {
    // With no reason stored: the screen says it from the email that came back.
    const stopped = { status: 'cancelled', cancelReason: null } as const;
    await updateMessage(tx, second.id, { ...UNWRITTEN, ...stopped });
    second.status = 'cancelled';
  } else if (second && !isBounced && second.status === 'cancelled' && !second.cancelReason) {
    await updateMessage(tx, second.id, UNWRITTEN);
  }
  if (!isBounced) {
    // It had arrived after all. What was made ready and not touched since is taken back.
    for (const row of messages) {
      if (row.replacesMessageId === messageId && row.status === 'needs_approval' && !row.isEdited)
        await updateMessage(tx, row.id, UNWRITTEN);
    }
    return false;
  }
  const outreach = await loadOutreach(pitchId, tx);
  if (outreach?.stage !== 'sent' || message.kind === 'reply' || !message.body) return false;
  if (!(await mayPitchTo(tx, pitchId))) return false;
  const next = await nextInLine(tx, messages);
  if (!next) return false;
  await updateMessage(tx, next.id, {
    ...UNWRITTEN,
    status: 'needs_approval',
    subject: message.subject,
    // Null: the candidate wrote their own opening. It stays, and the screen says to check it.
    body: withGreeting(message.body, greetingLine(next.toName)) ?? message.body,
    evidence: message.evidence,
    draftFailure: null,
    replacesMessageId: message.id,
    carriesFiles: message.kind === 'first' || message.carriesFiles,
  });
  await insertEvent(tx, {
    pitchId,
    userId: message.userId,
    kind: 'follow_up_drafted',
    detail:
      `To ${next.toName ?? next.toEmail}, because mail to ${message.toName ?? message.toEmail} came back`.slice(
        0,
        300,
      ),
    messageId: next.id,
    occurredAt: now,
  });
  return true;
}

/** The first name of the person it did not reach, when the text still has it. */
export function staleName(body: string | null, before: string | null, now: string | null) {
  const first = before?.trim().split(/\s+/)[0] ?? '';
  if (first.length < 2 || first.toLowerCase() === now?.trim().split(/\s+/)[0]?.toLowerCase())
    return null;
  const pattern = new RegExp(
    `(?<!\\p{L})${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`,
    'iu',
  );
  return pattern.test(body ?? '') ? first : null;
}
