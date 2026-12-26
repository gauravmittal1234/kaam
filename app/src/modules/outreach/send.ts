import { randomBytes } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import type { DbOrTx } from '@/lib/db';
import { AppError, errors } from '@/lib/errors';
import { enqueue } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import {
  getApprovedPitch,
  getPitch,
  isDoNotContact,
  markPitchSent,
  RECIPIENT_WEEKLY_CAP_DAYS,
  type ApprovalContent,
} from '@/modules/pitch';
import { getConfirmedProfile } from '@/modules/profile';
import { MailNotConnectedError, type MailAttachment } from '@/ports/mail';
import { getPorts } from '@/ports/registry';
import { messageHash } from './hash';
import {
  countSentSince,
  hasBouncedFor,
  insertEvent,
  insertMessage,
  inTransaction,
  lastSentTo,
  loadMessage,
  loadOutreach,
  loadReplyThread,
  loadStepMessage,
  lockKey,
  lockMessage,
  updateMessage,
  updateOutreach,
  upsertOutreach,
  type MessageRow,
  type OutreachRow,
} from './queries';
import { OUTREACH_SENDS_PER_DAY, SEND_ATTEMPTS, type MailState } from './types';

/**
 * Sending. Nothing goes out unless the candidate approved that exact content and then
 * pressed Send. The send itself is a background job that checks everything again at the
 * moment of sending, and can run any number of times without sending twice.
 */

export const OUTREACH_SEND_JOB = 'outreach.send';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND = 'That pitch was not found.';

export const SEND_MESSAGES = {
  off: 'Sending is switched off right now.',
  notConnected: 'Your mailbox is not connected, so nothing can be sent.',
  notApproved:
    'Approve this pitch before sending. If you changed something after approving, approve it again.',
  changed:
    'What is approved now is not what you asked to send, so nothing was sent. Check it and press Send again.',
  refused: 'The mailbox did not accept the message. Nothing was sent. Try again.',
} as const;

/** Whether mail can be sent here: with a working mailbox, with one that is not connected, or not at all. */
export function mailState(): MailState {
  const adapter = getConfig().adapters.mail;
  if (adapter === 'off') return 'off';
  // Gmail has no connect screen yet, so no candidate has a connected mailbox.
  if (adapter === 'gmail') return 'not_connected';
  return 'ready';
}

export function assertMailReady(): void {
  const state = mailState();
  if (state === 'off') throw errors.conflict(SEND_MESSAGES.off);
  if (state === 'not_connected') throw errors.conflict(SEND_MESSAGES.notConnected);
}

/** The address of a pitch's public page. The token is the only thing in it. */
export function pageUrl(token: string): string {
  return `${getConfig().appUrl}/p/${token}`;
}

/** The line of ours that follows the approved text. Shown to the candidate before they press Send. */
export const PAGE_LINK_LEAD = 'The case study is also online:';
export const linkLine = (token: string) => `${PAGE_LINK_LEAD} ${pageUrl(token)}`;

const firstBody = (approvedBody: string, token: string) => `${approvedBody}\n\n${linkLine(token)}`;

const dayText = (date: Date) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date);

/** The approved documents as plain files. No HTML and nothing remote. */
function attachmentsOf(content: ApprovalContent): MailAttachment[] {
  const encode = (text: string) => new TextEncoder().encode(text);
  return content.attachments.map((file) =>
    file.kind === 'case_study'
      ? {
          filename: 'case-study.md',
          contentType: 'text/markdown',
          content: encode(`${file.title ? `# ${file.title}\n\n` : ''}${file.body}\n`),
        }
      : { filename: 'resume.txt', contentType: 'text/plain', content: encode(`${file.body}\n`) },
  );
}

/**
 * Everything that must hold at the moment of sending, checked under locks so two sends
 * cannot both slip through: the do-not-contact list, an address that bounced, one new
 * pitch per recipient per week across all candidates, and the candidate's daily number.
 */
export async function assertMaySend(
  tx: DbOrTx,
  message: Pick<MessageRow, 'userId' | 'pitchId' | 'kind' | 'toEmail' | 'ccEmail'>,
  now: Date,
): Promise<void> {
  const addresses = [message.toEmail, message.ccEmail].filter((item): item is string => !!item);
  await lockKey(tx, `outreach-sends:${message.userId}`);
  // A fixed order, so two sends to the same people cannot wait on each other.
  for (const email of [...addresses].sort()) await lockKey(tx, `outreach-recipient:${email}`);

  for (const email of addresses) {
    if (await isDoNotContact(email)) {
      throw errors.conflict(
        `${email} is on the do-not-contact list, so Kaam will not write to it. Nothing was sent.`,
      );
    }
    if (await hasBouncedFor(tx, message.userId, email)) {
      throw errors.conflict(
        `Mail to ${email} came back undelivered before, so nothing was sent. Check the address.`,
      );
    }
    // Someone who wrote back is in a conversation: the weekly rule is about new pitches.
    if (message.kind === 'reply') continue;
    const since = new Date(now.getTime() - RECIPIENT_WEEKLY_CAP_DAYS * DAY_MS);
    const last = await lastSentTo(tx, email, since, message.pitchId);
    if (last) {
      const free = new Date(last.getTime() + RECIPIENT_WEEKLY_CAP_DAYS * DAY_MS);
      throw errors.conflict(
        `${email} has already had a pitch through Kaam this week, and we hold to one a week per person. You can send this from ${dayText(free)}.`,
      );
    }
  }
  const used = await countSentSince(tx, message.userId, new Date(now.getTime() - DAY_MS));
  if (used >= OUTREACH_SENDS_PER_DAY) {
    throw errors.rateLimited(
      `You have sent ${OUTREACH_SENDS_PER_DAY} messages in the last 24 hours, which is the limit. Try again tomorrow.`,
    );
  }
}

/**
 * The candidate presses Send on an approved pitch. Checks what can be checked now, makes
 * the pitch's page and its first message, and queues the send. Pressing it again while
 * the first is still queued does nothing new.
 */
export async function requestSend(
  userId: number,
  pitchId: number,
  options: { now?: Date } = {},
): Promise<{ messageId: number }> {
  const now = options.now ?? new Date();
  const pitch = await getPitch(userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  if (pitch.sentAt) throw errors.conflict('This pitch has already been sent.');
  assertMailReady();
  const approved = await getApprovedPitch(userId, pitchId);
  const profile = await getConfirmedProfile(userId);
  if (!approved || !profile) throw errors.conflict(SEND_MESSAGES.notApproved);
  const { content } = approved;
  const caseStudy = content.attachments.find((file) => file.kind === 'case_study');

  const result = await inTransaction(async (tx) => {
    const target = {
      userId,
      pitchId,
      kind: 'first' as const,
      toEmail: content.to.email,
      ccEmail: content.cc?.email ?? null,
    };
    await assertMaySend(tx, target, now);
    const outreach = await upsertOutreach(tx, {
      pitchId,
      userId,
      pageToken: randomBytes(32).toString('base64url'),
      pageCandidateName: profile.fullName.slice(0, 120),
      pageRoleTitle: pitch.role.title.slice(0, 300),
      pageCompanyName: pitch.company.name.slice(0, 200),
      pageCaseStudyTitle: caseStudy?.title?.slice(0, 200) ?? null,
      pageCaseStudyBody: caseStudy?.body ?? '',
      voiceIntroId: content.voiceIntroId,
    });
    const values = {
      status: 'queued' as const,
      toName: content.to.fullName,
      toEmail: content.to.email,
      ccEmail: content.cc?.email ?? null,
      recipientType: content.to.type,
      subject: content.subject.slice(0, 300),
      body: firstBody(content.body, outreach.pageToken),
      approvedAt: approved.approvedAt,
      approvedHash: approved.hash,
    };
    const existing = await loadStepMessage(pitchId, 0, tx);
    if (existing) {
      if (existing.status === 'sent') throw errors.conflict('This pitch has already been sent.');
      if (existing.status === 'queued' && existing.approvedHash === approved.hash) {
        return { messageId: existing.id, queue: false };
      }
      await updateMessage(tx, existing.id, { ...values, failure: null });
      return { messageId: existing.id, queue: true };
    }
    const inserted = await insertMessage(tx, {
      pitchId,
      userId,
      kind: 'first',
      step: 0,
      ...values,
    });
    if (!inserted) throw errors.conflict('This pitch is already being sent.');
    await recordAudit(
      {
        actorUserId: userId,
        action: 'pitch.send_requested',
        subjectType: 'pitch',
        subjectId: pitchId,
        detail: { fingerprint: approved.hash.slice(0, 12) },
      },
      tx,
    );
    return { messageId: inserted.id, queue: true };
  });
  if (result.queue) {
    await enqueue(
      OUTREACH_SEND_JOB,
      { messageId: result.messageId },
      { maxAttempts: SEND_ATTEMPTS },
    );
  }
  return { messageId: result.messageId };
}

class Refusal extends Error {}

interface Sendable {
  attachments: MailAttachment[];
  /** Follow-ups to plan once the first email has gone. */
  followUps: ApprovalContent['followUps'];
  threadId?: string;
  inReplyTo?: string;
}

/** Re-read the approval behind a queued message. Throws a Refusal when it no longer stands. */
async function approvedContentFor(message: MessageRow, outreach: OutreachRow): Promise<Sendable> {
  if (message.kind === 'first') {
    // The pitch's own approval is read again now, and re-checks its fingerprint itself.
    const approved = await getApprovedPitch(message.userId, message.pitchId);
    if (!approved) throw new Refusal(SEND_MESSAGES.notApproved);
    const { content } = approved;
    const same =
      approved.hash === message.approvedHash &&
      content.subject.slice(0, 300) === message.subject &&
      firstBody(content.body, outreach.pageToken) === message.body &&
      content.to.email === message.toEmail &&
      (content.cc?.email ?? null) === message.ccEmail;
    if (!same) throw new Refusal(SEND_MESSAGES.changed);
    return { attachments: attachmentsOf(content), followUps: content.followUps };
  }
  if (!message.approvedHash || messageHash(message) !== message.approvedHash) {
    throw new Refusal(SEND_MESSAGES.changed);
  }
  if (message.kind === 'follow_up') return { attachments: [], followUps: [] };
  // A reply goes on the thread of the message that was answered.
  const thread =
    message.replyToReplyId === null
      ? null
      : await loadReplyThread(message.userId, message.replyToReplyId);
  if (!thread?.threadId) throw new Refusal('The conversation this reply belongs to was not found.');
  return {
    attachments: [],
    followUps: [],
    threadId: thread.threadId,
    ...(thread.rfcMessageId ? { inReplyTo: thread.rfcMessageId } : {}),
  };
}

const idempotencyKey = (message: MessageRow) =>
  message.step !== null
    ? `pitch-${message.pitchId}-step-${message.step}`
    : `pitch-${message.pitchId}-reply-${message.id}`;

const recipientText = (message: MessageRow) =>
  `To ${message.toName ? `${message.toName} (${message.toEmail})` : message.toEmail}${
    message.ccEmail ? `, CC ${message.ccEmail}` : ''
  }`;

/**
 * The send job. Acts only on a queued message; re-reads the approval; checks the
 * do-not-contact list and the limits again; hands the mailbox a key that is the same on
 * every try; and records the result. A refusal ends as "failed" with a sentence for the
 * candidate. A mailbox error is thrown so the job is tried again, until the last try.
 */
export async function runSend(
  messageId: number,
  options: { now?: Date; finalAttempt?: boolean } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const seen = await loadMessage(messageId);
  if (!seen || seen.status !== 'queued') return;
  const log = getLogger().child({ messageId, pitchId: seen.pitchId });

  const refuse = async (reason: string) => {
    await inTransaction(async (tx) => {
      const message = await lockMessage(tx, messageId);
      if (!message || message.status !== 'queued') return;
      await updateMessage(tx, messageId, { status: 'failed', failure: reason.slice(0, 300) });
      await insertEvent(tx, {
        pitchId: message.pitchId,
        userId: message.userId,
        kind: 'send_failed',
        messageId,
        occurredAt: now,
      });
    });
    log.warn('outreach.send_refused');
  };

  try {
    await inTransaction(async (tx) => {
      const message = await lockMessage(tx, messageId);
      if (!message || message.status !== 'queued') return;
      const outreach = await loadOutreach(message.pitchId, tx);
      if (!outreach) throw new Refusal(SEND_MESSAGES.notApproved);
      const sendable = await approvedContentFor(message, outreach);
      await assertMaySend(tx, message, now);

      const sent = await getPorts().mail.send({
        accountId: message.userId,
        idempotencyKey: idempotencyKey(message),
        fromName: outreach.pageCandidateName,
        to: [message.toEmail],
        cc: message.ccEmail ? [message.ccEmail] : [],
        subject: message.subject ?? '',
        bodyText: message.body ?? '',
        attachments: sendable.attachments,
        ...(sendable.threadId ? { threadId: sendable.threadId } : {}),
        ...(sendable.inReplyTo ? { inReplyTo: sendable.inReplyTo } : {}),
      });

      await updateMessage(tx, messageId, {
        status: 'sent',
        sentAt: now,
        providerMessageId: sent.messageId,
        providerThreadId: sent.threadId,
        rfcMessageId: sent.rfcMessageId,
        failure: null,
      });
      const event = { pitchId: message.pitchId, userId: message.userId, occurredAt: now };
      if (message.kind === 'first') {
        await markPitchSent(message.userId, message.pitchId, now, tx);
        await updateOutreach(tx, message.pitchId, {
          stage: 'sent',
          stageChangedAt: now,
          pagePublishedAt: now,
        });
        await insertEvent(tx, {
          ...event,
          kind: 'sent',
          detail: recipientText(message),
          messageId,
        });
        for (const [index, next] of sendable.followUps.entries()) {
          const planned = await insertMessage(tx, {
            pitchId: message.pitchId,
            userId: message.userId,
            kind: 'follow_up',
            step: index + 1,
            status: 'planned',
            dueAt: new Date(now.getTime() + next.afterDays * DAY_MS),
            recipientType: next.type,
            toName: next.fullName,
            toEmail: next.email,
          });
          if (planned) {
            await insertEvent(tx, {
              ...event,
              kind: 'follow_up_planned',
              detail: `To ${next.fullName ?? next.email}, due ${dayText(planned.dueAt as Date)}`,
              messageId: planned.id,
            });
          }
        }
      } else {
        await insertEvent(tx, {
          ...event,
          kind: message.kind === 'reply' ? 'reply_sent' : 'follow_up_sent',
          detail: recipientText(message),
          messageId,
        });
      }
    });
    log.info('outreach.sent');
  } catch (error) {
    if (error instanceof Refusal) return refuse(error.message);
    if (error instanceof AppError && error.code !== 'internal') return refuse(error.message);
    if (error instanceof MailNotConnectedError) return refuse(SEND_MESSAGES.notConnected);
    if (options.finalAttempt) {
      log.error('outreach.send_failed', { err: error });
      return refuse(SEND_MESSAGES.refused);
    }
    throw error;
  }
}
