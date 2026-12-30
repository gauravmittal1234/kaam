import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getEmailRules, signOffFor } from '@/modules/email-rules';
import { messageBrief } from '@/modules/pitch';
import {
  earlierParagraphs,
  followUpAsk,
  greeting,
  isOwnName,
  PROGRAM_GREETING,
  REPLY_PROMPT,
  replyTarget,
  saveDraft,
  saveReplyDraft,
} from './drafts';
import { inTransaction, loadOutreach, loadStepMessage, lockOwnMessage } from './queries';
import { inThread, isSecondEmail } from './second-email';
import { linkLine } from './send';

/**
 * Follow-ups and replies written by the candidate's own AI, by copy and paste. No AI of ours is
 * called. What comes back becomes a draft like one they typed: it says that it was not checked,
 * and it goes only when they approve it.
 */

/** Theirs is not put in: it came from their mailbox, and only they may pass it on. */
const THEIR_REPLY = '[Paste their message here before you send this]';

const NOT_FOUND = 'That message was not found.';

async function ownFollowUp(userId: number, messageId: number) {
  const message = await inTransaction((tx) => lockOwnMessage(tx, userId, messageId));
  if (message?.kind !== 'follow_up') throw errors.notFound(NOT_FOUND);
  const [outreach, first] = await Promise.all([
    loadOutreach(message.pitchId),
    loadStepMessage(message.pitchId, 0),
  ]);
  if (!outreach || !first) throw errors.notFound(NOT_FOUND);
  return { message, outreach, first, isSecond: isSecondEmail(message, first) };
}

export async function getFollowUpBrief(userId: number, messageId: number): Promise<string> {
  const { message, outreach, first, isSecond } = await ownFollowUp(userId, messageId);
  return messageBrief(userId, message.pitchId, {
    ...followUpAsk(isSecond),
    context: [
      {
        label: 'earlier_email',
        text: earlierParagraphs(first.body ?? '', outreach.pageCandidateName, outreach.pageToken),
      },
    ],
  });
}

export async function getReplyBrief(userId: number, pitchId: number): Promise<string> {
  // Only where there is somebody to answer.
  await inTransaction((tx) => replyTarget(tx, userId, pitchId));
  return messageBrief(userId, pitchId, {
    prompt: REPLY_PROMPT,
    context: [{ label: 'their_reply_untrusted', text: THEIR_REPLY }],
  });
}

/** The words alone: a code block, a greeting or a name the AI put there all the same goes. */
function middleOf(text: string, candidateName: string): string {
  const parts = text
    .replace(/\r\n?/g, '\n')
    .replace(/^\s*```.*$/gm, '')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (PROGRAM_GREETING.test(parts[0] ?? '')) parts.shift();
  if (isOwnName(parts.at(-1) ?? '', candidateName)) parts.pop();
  const middle = parts.join('\n\n');
  if (!middle) throw errors.validation('Paste what your AI wrote first.');
  return middle;
}

export async function saveOwnFollowUp(
  userId: number,
  messageId: number,
  text: string,
): Promise<void> {
  const { message, outreach, first, isSecond } = await ownFollowUp(userId, messageId);
  const name = outreach.pageCandidateName;
  await saveDraft(userId, messageId, {
    subject: (isSecond ? inThread(first.subject) : first.subject) ?? '',
    body: [
      greeting(message.toName),
      middleOf(text, name),
      linkLine(outreach.pageToken),
      signOffFor(name, await getEmailRules(userId)),
    ].join('\n\n'),
  });
}

export async function saveOwnReply(userId: number, pitchId: number, text: string): Promise<void> {
  const { toName } = await inTransaction((tx) => replyTarget(tx, userId, pitchId));
  const outreach = await loadOutreach(pitchId, getDb());
  if (!outreach) throw errors.notFound(NOT_FOUND);
  const name = outreach.pageCandidateName;
  await saveReplyDraft(userId, pitchId, {
    body: [
      greeting(toName),
      middleOf(text, name),
      signOffFor(name, await getEmailRules(userId)),
    ].join('\n\n'),
  });
}
