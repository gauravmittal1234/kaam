import { recordAudit } from '@/lib/audit';
import { errors, isAppError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { getMailbox } from '@/modules/mailbox';
import { releasePitchSendLock } from '@/modules/pitch';
import { MailNotConnectedError, type SentMail } from '@/ports/mail';
import { getPorts } from '@/ports/registry';
import {
  eraseIfOrphaned,
  insertEvent,
  inTransaction,
  loadMessage,
  lockOwnMessage,
  updateMessage,
  type MessageRow,
} from './queries';
import { recordSent, SEND_MESSAGES } from './send';
import { isInDoubt } from './types';

export const SETTLE_ANSWERS = ['sent', 'not_sent'] as const;
export type SettleAnswer = (typeof SETTLE_ANSWERS)[number];
/**
 * found: the mailbox shows the message, whatever the candidate thought.
 * recorded: taken as sent on the candidate's word; replies to it cannot be seen.
 * released: taken as not sent; the candidate may press Send again.
 */
export type SettleResult = 'found' | 'recorded' | 'released';

const NOT_FOUND = 'That message was not found.';
const ALREADY = 'This has already been settled. Reload the page to see how.';

type OpenSend = MessageRow & { sendKey: string };
const isOpen = (message: MessageRow): message is OpenSend =>
  message.status === 'sending' &&
  message.handedAt === null &&
  message.settledAt === null &&
  message.sendKey !== null;

/**
 * The candidate looks in their own Sent folder and settles a send Rolish could not confirm.
 *
 * The mailbox is asked first, every time. If it shows the message, that is the answer.
 * "Not there" is accepted only once the mailbox has been asked and does not show it, which
 * also closes the old key for good (`MailPort.lookUp`): a job still holding it can no
 * longer post, so the new Send cannot become a second copy. Only when that mailbox has been
 * disconnected, so that no job can reach it either, is the candidate's word enough.
 */
export async function settleSend(
  userId: number,
  messageId: number,
  answer: SettleAnswer,
  options: { now?: Date } = {},
): Promise<SettleResult> {
  const now = options.now ?? new Date();
  const seen = await loadMessage(messageId);
  if (!seen || seen.userId !== userId) throw errors.notFound(NOT_FOUND);
  if (!isOpen(seen)) throw errors.conflict(ALREADY);
  if (!isInDoubt(seen, now)) {
    throw errors.conflict('Rolish is still checking this with your mailbox. Give it ten minutes.');
  }
  const { sendKey } = seen;

  let found: SentMail | null = null;
  try {
    found = await getPorts().mail.lookUp({
      accountId: userId,
      mailboxId: seen.mailboxId,
      idempotencyKey: sendKey,
    });
  } catch (error) {
    if (error instanceof MailNotConnectedError) {
      const mailbox = await getMailbox(userId);
      if (mailbox && mailbox.id === seen.mailboxId) {
        throw errors.conflict(
          'Google needs you to reconnect your Gmail before this can be checked. Reconnect it, then answer again.',
        );
      }
    } else {
      if (!isAppError(error)) getLogger().warn('outreach.settle_check_failed', { err: error });
      throw errors.conflict(
        'Your Sent folder could not be checked just now, so nothing was changed. Try again in a minute.',
      );
    }
  }

  const result: SettleResult = found ? 'found' : answer === 'sent' ? 'recorded' : 'released';
  await inTransaction(async (tx) => {
    const message = await lockOwnMessage(tx, userId, messageId);
    // Someone (a job, or the other button) got here first.
    if (!message || !isOpen(message) || message.sendKey !== sendKey) {
      throw errors.conflict(ALREADY);
    }
    if (found) {
      await updateMessage(tx, messageId, {
        handedAt: message.sendStartedAt,
        providerMessageId: found.messageId,
        providerThreadId: found.threadId,
        rfcMessageId: found.rfcMessageId,
        failure: null,
      });
    } else if (answer === 'sent') {
      await updateMessage(tx, messageId, { settledAt: now, failure: null });
    } else {
      await updateMessage(tx, messageId, {
        status: 'failed',
        failure: SEND_MESSAGES.settledNotSent,
        sendKey: null,
        sendHash: null,
        sendStartedAt: null,
        sendRound: message.sendRound + 1,
      });
      if (message.kind === 'first') await releasePitchSendLock(userId, message.pitchId, tx);
      await eraseIfOrphaned(tx, message);
      await insertEvent(tx, {
        pitchId: message.pitchId,
        userId,
        kind: 'send_failed',
        detail: 'You checked your Sent folder and it was not there',
        messageId,
        occurredAt: now,
      });
    }
    await recordAudit(
      {
        actorUserId: userId,
        action: 'outreach.send_settled',
        subjectType: 'outreach_message',
        subjectId: messageId,
        detail: { answer, result },
      },
      tx,
    );
  });
  if (result !== 'released') await recordSent(messageId);
  return result;
}
