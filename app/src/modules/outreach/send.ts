import { randomBytes } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb, type DbOrTx } from '@/lib/db';
import { AppError, errors } from '@/lib/errors';
import { enqueueIn } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import type { SharedFacts } from '@/lib/shared-facts';
import {
  APPLIED_LOCKED,
  approvePitch,
  freeDay,
  getApprovedFollowUps,
  getApprovedPitch,
  getPitch,
  getPitchDocuments,
  isAppliedWith,
  isDoNotContact,
  isSendableAddress,
  lockPitchForSend,
  lookBackFrom,
  mailboxOf,
  markPitchSent,
  mayPitchTo,
  notYet,
  notYetText,
  PITCH_CHANGED,
  PITCH_ON_HOLD,
  recordRolishNotice,
  releasePitchSendLock,
  SELF_SENT_LOCKED,
  type ApprovalContent,
  type NotYet,
} from '@/modules/pitch';
import { isAccountOpen } from '@/modules/account-deletion';
import { getMailbox, mayConnectGmail } from '@/modules/mailbox';
import { getConfirmedProfile } from '@/modules/profile';
import { pitchAttachments, type ContactItem } from '@/modules/resumes';
import {
  MailDeliveryUnknownError,
  MailNotConnectedError,
  MailRefusedError,
  type MailAttachment,
  type OutboundMail,
  type SentMail,
} from '@/ports/mail';
import { getPorts } from '@/ports/registry';
import { mailHash, messageHash } from './hash';
import {
  countSentSince,
  eraseIfOrphaned,
  hasBouncedFor,
  insertEvent,
  insertMessage,
  isUnseen,
  inTransaction,
  listMessages,
  loadBouncedAmong,
  loadMessage,
  loadOutreach,
  loadReplyThread,
  loadSentTo,
  lockKey,
  lockStepMessage,
  lockMessage,
  updateMessage,
  updateOutreach,
  upsertOutreach,
  type MessageRow,
  type OutreachRow,
  loadStepMessage,
} from './queries';
import { isSecondEmail } from './second-email';
import { checkReplies } from './replies';
import {
  CONNECTION_ENDED,
  OUTREACH_SENDS_PER_DAY,
  SEND_ATTEMPTS,
  SEND_QUEUE_MAX_HOURS,
  type MailStatus,
} from './types';

/**
 * Sending. Nothing goes out unless the candidate approved that exact content and then
 * pressed Send. The send itself is a background job that checks everything again at the
 * moment of sending, and can run any number of times without sending twice.
 *
 * The job works in three steps, each committed on its own:
 *   1. commit to the send: check everything, store the key and the fingerprint of the exact
 *      mail, mark the message "sending" and hold the pitch still;
 *   2. hand the mail to the mailbox, and write down at once that the mailbox has it;
 *   3. everything that follows from a sent message: the pitch, its page, the follow-ups.
 * A job that stops anywhere is picked up at the step that is missing. Once step 2 has been
 * written down nothing can turn the message into "failed, nothing was sent".
 */

export const OUTREACH_SEND_JOB = 'outreach.send';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND = 'That pitch was not found.';

export const SEND_MESSAGES = {
  off: 'Sending is switched off right now.',
  notConnected: 'Your mailbox is not connected, so nothing can be sent.',
  needsReconnect: CONNECTION_ENDED,
  otherMailbox:
    'Your mailbox changed after you pressed Send, so nothing was sent. Check the address it goes from and press Send again.',
  otherAddress:
    'The mailbox this goes from changed after you opened the pitch, so nothing was sent. Check the address and send it again.',
  settledNotSent: 'You checked your Sent folder and it was not there. Press Send to send it again.',
  notApproved:
    'Approve this pitch before sending. If you changed something after approving, approve it again.',
  changed:
    'What is approved now is not what you asked to send, so nothing was sent. Check it and press Send again.',
  files:
    'Your case study and resume could not be made into PDF files, so nothing was sent. Press Send again. If it happens twice, check them for unusual characters.',
  refused: 'The mailbox did not accept the message. Nothing was sent. Try again.',
  refusedByRule:
    'Gmail refused to send this message and did not say why. Nothing was sent. Your Gmail is still connected. If it is a work or college account, its administrator may not allow this.',
  repliesUnseen:
    'Rolish has not found an earlier email of this pitch in your mailbox, so it cannot tell whether anyone replied. This follow-up was not sent. Rolish keeps looking. You can also write from your own mailbox.',
  expired:
    'This waited too long to be sent, so it was stopped. Nothing was sent. Press Send again.',
  unknown:
    'We could not confirm that your mailbox took this message. Rolish is checking and will not send it a second time.',
} as const;

/** Whether mail can be sent here: with a working mailbox, with one that is not connected, or not at all. */
export async function mailState(userId: number): Promise<MailStatus> {
  const adapter = getConfig().adapters.mail;
  if (adapter === 'off') return { state: 'off', address: null };
  if (adapter !== 'gmail') return { state: 'ready', address: null };
  const mailbox = await getMailbox(userId);
  if (!mailbox) {
    return { state: (await mayConnectGmail(userId)) ? 'not_connected' : 'off', address: null };
  }
  return {
    state: mailbox.status === 'connected' ? 'ready' : 'needs_reconnect',
    address: mailbox.address,
  };
}

/** Refuses with a sentence when nothing can be sent. Returns the mailbox mail would go from, if it is a connected one. */
export async function assertMailReady(userId: number): Promise<number | null> {
  const adapter = getConfig().adapters.mail;
  if (adapter === 'off') throw errors.conflict(SEND_MESSAGES.off);
  if (adapter !== 'gmail') return null;
  const mailbox = await getMailbox(userId);
  if (!mailbox) {
    const isOffered = await mayConnectGmail(userId);
    throw errors.conflict(isOffered ? SEND_MESSAGES.notConnected : SEND_MESSAGES.off);
  }
  if (mailbox.status !== 'connected') throw errors.conflict(SEND_MESSAGES.needsReconnect);
  return mailbox.id;
}

/**
 * A follow-up goes out only while replies to the pitch can be checked, and an answer only
 * on its own thread. Both need the mailbox the conversation was started from.
 */
export async function assertSameMailbox(
  tx: DbOrTx,
  message: Pick<MessageRow, 'userId' | 'pitchId' | 'kind' | 'replyToReplyId'>,
  mailboxId: number | null,
): Promise<void> {
  if (message.kind === 'first') return;
  const used =
    message.kind === 'reply' && message.replyToReplyId !== null
      ? [await loadReplyThread(message.userId, message.replyToReplyId)]
      : (await listMessages(message.pitchId, tx)).filter((item) => item.status === 'sent');
  if (used.some((item) => item && item.mailboxId !== mailboxId)) {
    throw errors.conflict(
      'This pitch was sent from another mailbox, and Rolish cannot see replies there. Nothing was sent. Connect that mailbox again to carry on here, or write from it yourself.',
    );
  }
  if (message.kind === 'follow_up' && (await listMessages(message.pitchId, tx)).some(isUnseen)) {
    throw errors.conflict(SEND_MESSAGES.repliesUnseen);
  }
}

/** The address of a pitch's public page. The token is the only thing in it. */
export function pageUrl(token: string): string {
  return `${getConfig().appUrl}/p/${token}`;
}

/** The line of ours that follows the approved text. Shown to the candidate before they press Send. */
export const PAGE_LINK_LEAD = 'The case study is also online:';
export const linkLine = (token: string) => `${PAGE_LINK_LEAD} ${pageUrl(token)}`;

const firstBody = (approvedBody: string, token: string) => `${approvedBody}\n\n${linkLine(token)}`;

/** The approved words of the two documents, and the name on them. */
interface Documents {
  caseStudyTitle: string | null;
  caseStudyBody: string;
  resumeBody: string;
  resumeContact: ContactItem[];
}

function documentsOf(content: ApprovalContent): Documents {
  const caseStudy = content.attachments.find((file) => file.kind === 'case_study');
  const resume = content.attachments.find((file) => file.kind === 'resume');
  return {
    caseStudyTitle: caseStudy?.title ?? null,
    caseStudyBody: caseStudy?.body ?? '',
    resumeBody: resume?.body ?? '',
    resumeContact: content.resumeContact,
  };
}

/**
 * The approved documents as two PDFs. The same words and name always make the same bytes, so a
 * second try is the same mail. Throws when either cannot be made: a pitch never goes without
 * its files.
 */
async function attachmentsFrom(
  { caseStudyTitle, caseStudyBody, resumeBody, resumeContact }: Documents,
  candidateName: string,
): Promise<MailAttachment[]> {
  const files = await pitchAttachments({
    candidateName,
    caseStudyTitle,
    caseStudyBody,
    resumeBody,
    resumeContact,
  });
  return files.map(({ name, type, bytes }) => ({
    filename: name,
    contentType: type,
    content: bytes,
  }));
}

/**
 * The plain files an email carried before 27 December 2026. Only to finish one begun then, so
 * every byte has to be as it was: the stored text goes in untouched.
 */
function plainAttachmentsFrom(files: Documents): MailAttachment[] {
  const encode = (text: string) => new TextEncoder().encode(text);
  return [
    {
      filename: 'case-study.md',
      contentType: 'text/markdown',
      content: encode(
        `${files.caseStudyTitle ? `# ${files.caseStudyTitle}\n\n` : ''}${files.caseStudyBody}\n`,
      ),
    },
    { filename: 'resume.txt', contentType: 'text/plain', content: encode(`${files.resumeBody}\n`) },
  ];
}

/** Which of these addresses cannot have this pitch yet, and from when: the latest one. */
async function firstWait(
  tx: DbOrTx,
  { userId, pitchId }: { userId: number; pitchId: number },
  emails: string[],
  now: Date,
): Promise<NotYet | null> {
  const sent = await loadSentTo(tx, emails, lookBackFrom(now), pitchId);
  return (
    emails
      .flatMap((email) => notYet(email, sent.get(mailboxOf(email)) ?? [], userId, now) ?? [])
      .sort((a, b) => b.from.getTime() - a.from.getTime())[0] ?? null
  );
}

/**
 * The same rule, asked before anything is pressed, so that nobody is led to a button that
 * refuses. It is asked again under a lock when they approve and when they send.
 */
export async function tooSoonFor(
  pitch: { userId: number; pitchId: number },
  emails: string[],
  { now = new Date() }: { now?: Date } = {},
): Promise<(NotYet & { text: string }) | null> {
  const wait = await firstWait(getDb(), pitch, emails, now);
  return wait && { ...wait, text: notYetText(wait) };
}

/**
 * The same for a whole list of first emails, asked once: which cannot go yet, and which have
 * an address that sent this person's mail back. By the `key` each was given with.
 */
export async function whenEachCanGo(
  userId: number,
  first: { key: number; pitchId: number | null; emails: string[] }[],
  { now = new Date() }: { now?: Date } = {},
): Promise<{ waits: Map<number, NotYet>; bounced: Set<string> }> {
  const emails = [...new Set(first.flatMap((item) => item.emails))];
  const [sent, bounced] = await Promise.all([
    loadSentTo(getDb(), emails, lookBackFrom(now)),
    loadBouncedAmong(userId, emails),
  ]);
  const waits = new Map<number, NotYet>();
  for (const item of first) {
    const wait = item.emails
      .flatMap((email) => {
        const lately = sent.get(mailboxOf(email)) ?? [];
        return (
          notYet(
            email,
            lately.filter((one) => one.pitchId !== item.pitchId),
            userId,
            now,
          ) ?? []
        );
      })
      .sort((a, b) => b.from.getTime() - a.from.getTime())[0];
    if (wait) waits.set(item.key, wait);
  }
  return { waits, bounced };
}

/**
 * Everything that must hold at the moment of sending, checked under locks so two sends
 * cannot both slip through: the do-not-contact list, an address that bounced, how
 * many new pitches one address may have (`notYet`), and the candidate's daily number.
 */
export async function assertMaySend(
  tx: DbOrTx,
  message: Pick<MessageRow, 'userId' | 'pitchId' | 'kind' | 'toEmail' | 'ccEmail'> & {
    id?: number;
  },
  now: Date,
): Promise<void> {
  const addresses = [message.toEmail, message.ccEmail].filter((item): item is string => !!item);
  await lockKey(tx, `outreach-sends:${message.userId}`);
  // A fixed order, so two sends to the same people cannot wait on each other.
  for (const email of [...new Set(addresses.map(mailboxOf))].sort()) {
    await lockKey(tx, `outreach-recipient:${email}`);
  }

  for (const email of addresses) {
    if (!isSendableAddress(email)) {
      throw errors.conflict(
        'This address is not one Rolish can write to, so nothing was sent. Check the address.',
      );
    }
    if (await isDoNotContact(email)) {
      throw errors.conflict(
        `${email} is on the do-not-contact list, so Rolish will not write to it. Nothing was sent.`,
      );
    }
    if (await hasBouncedFor(tx, message.userId, email)) {
      throw errors.conflict(
        `Mail to ${email} came back undelivered before, so nothing was sent. Check the address.`,
      );
    }
    // Someone who wrote back is in a conversation: the weekly rule is about new pitches.
    if (message.kind === 'reply') continue;
    const wait = await firstWait(tx, message, [email], now);
    if (wait) throw errors.conflict(notYetText(wait));
  }
  const used = await countSentSince(
    tx,
    message.userId,
    new Date(now.getTime() - DAY_MS),
    message.id ?? 0,
  );
  if (used >= OUTREACH_SENDS_PER_DAY) {
    throw errors.rateLimited(
      `You have sent ${OUTREACH_SENDS_PER_DAY} messages in the last 24 hours, which is the limit. Try again tomorrow.`,
    );
  }
}

export interface SeenBeforeSend {
  fingerprint: string;
  /** The address the screen said it goes from. Null: it named none. */
  from: string | null;
}

/**
 * One deliberate press: the candidate has read who it goes to and approves exactly that, and
 * it is sent. The approval is recorded as it always is, for the words, identity and people on
 * the screen, and the send reads it again. If the send is refused, the approval stands and
 * nothing has gone. Only a screen that showed all of it may call this.
 */
export async function approveAndSend(
  userId: number,
  pitchId: number,
  options: {
    now?: Date;
    seen: SeenBeforeSend;
    rolishNoticeShown?: boolean;
    shared?: SharedFacts;
    sourcesNoticeShown?: boolean;
  },
): Promise<{ messageId: number }> {
  // Nothing is approved that could not go anyway.
  await assertMailReady(userId);
  await approvePitch(userId, pitchId, { now: options.now, seen: options.seen.fingerprint });
  return requestSend(userId, pitchId, options);
}

/**
 * The candidate presses Send on an approved pitch. Checks what can be checked now, makes
 * the pitch's page and its first message, and queues the send. Pressing it again while
 * the first is still queued does nothing new.
 */
export async function requestSend(
  userId: number,
  pitchId: number,
  options: {
    now?: Date;
    /** The screen said the pitch would also appear for the hiring team on Rolish. */
    rolishNoticeShown?: boolean;
    /** What they ticked to share with that team. */
    shared?: SharedFacts;
    /** The screen said the page shows where its facts about the company were read. */
    sourcesNoticeShown?: boolean;
    /** What was on the screen: the words and people by their fingerprint, and the mailbox. */
    seen?: SeenBeforeSend;
  } = {},
): Promise<{ messageId: number }> {
  const now = options.now ?? new Date();
  const pitch = await getPitch(userId, pitchId);
  if (!pitch) throw errors.notFound(NOT_FOUND);
  if (pitch.sentAt) throw errors.conflict('This pitch has already been sent.');
  if (pitch.selfSent) throw errors.conflict(SELF_SENT_LOCKED);
  if (await isAppliedWith(pitchId)) throw errors.conflict(APPLIED_LOCKED);
  const mailboxId = await assertMailReady(userId);
  if (options.seen && (await mailState(userId)).address !== options.seen.from) {
    throw errors.conflict(SEND_MESSAGES.otherAddress);
  }
  const profile = await getConfirmedProfile(userId);

  const result = await inTransaction(async (tx) => {
    // The message first, then the pitch: the same order as the send job, so the two cannot
    // wait on each other. A send that has been committed to is never started over.
    const existing = await lockStepMessage(tx, pitchId, 0);
    if (existing?.status === 'sending') return { messageId: existing.id, queue: false };
    // Before the approval is read: a company on hold is no reason to cancel it.
    if (!(await mayPitchTo(tx, pitchId))) throw errors.conflict(PITCH_ON_HOLD);
    // Read under the pitch's lock, which is held until this transaction ends.
    const approved = await getApprovedPitch(userId, pitchId, tx);
    if (!approved || !profile) return { messageId: 0, queue: false };
    if (options.seen && approved.hash !== options.seen.fingerprint) {
      throw errors.conflict(PITCH_CHANGED);
    }
    const { content } = approved;
    await recordRolishNotice(
      userId,
      pitchId,
      options.rolishNoticeShown === true,
      tx,
      options.shared,
    );
    const caseStudy = content.attachments.find((file) => file.kind === 'case_study');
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
      pageCandidateName: approved.candidateName.slice(0, 120),
      pageRoleTitle: pitch.role.title.slice(0, 300),
      pageCompanyName: pitch.company.name.slice(0, 200),
      pageCaseStudyTitle: caseStudy?.title?.slice(0, 200) ?? null,
      pageCaseStudyBody: caseStudy?.body ?? '',
      areSourcesShown: options.sourcesNoticeShown === true,
      voiceIntroId: content.voiceIntroId,
    });
    const values = {
      status: 'queued' as const,
      queuedAt: now,
      mailboxId,
      toName: content.to.fullName,
      toEmail: content.to.email,
      ccEmail: content.cc?.email ?? null,
      recipientType: content.to.type,
      subject: content.subject.slice(0, 300),
      body: firstBody(content.body, outreach.pageToken),
      approvedAt: approved.approvedAt,
      approvedHash: approved.hash,
    };
    const queue = (messageId: number) =>
      enqueueIn(tx, OUTREACH_SEND_JOB, { messageId }, { maxAttempts: SEND_ATTEMPTS });
    if (existing) {
      if (existing.status === 'sent') throw errors.conflict('This pitch has already been sent.');
      if (
        existing.status === 'queued' &&
        existing.approvedHash === approved.hash &&
        existing.mailboxId === mailboxId
      ) {
        return { messageId: existing.id, queue: false };
      }
      await updateMessage(tx, existing.id, { ...values, failure: null });
      await queue(existing.id);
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
    // The job is queued with the message: one cannot exist without the other.
    await queue(inserted.id);
    return { messageId: inserted.id, queue: true };
  });
  // The approval did not stand (and has been cancelled, which is why this is outside).
  if (result.messageId === 0) throw errors.conflict(SEND_MESSAGES.notApproved);
  return { messageId: result.messageId };
}

class Refusal extends Error {}

/** The thread and the message a reply answers. Throws a Refusal when it cannot be found. */
async function replyThread(message: MessageRow): Promise<{ threadId: string; inReplyTo?: string }> {
  const thread =
    message.replyToReplyId === null
      ? null
      : await loadReplyThread(message.userId, message.replyToReplyId);
  if (!thread?.threadId) throw new Refusal('The conversation this reply belongs to was not found.');
  return {
    threadId: thread.threadId,
    ...(thread.rfcMessageId ? { inReplyTo: thread.rfcMessageId } : {}),
  };
}

/** Where a message goes: a reply and a second email to the same person stay in their thread. */
async function threadFor(message: MessageRow): Promise<{ threadId?: string; inReplyTo?: string }> {
  if (message.kind === 'reply') return replyThread(message);
  const first = await loadStepMessage(message.pitchId, 0);
  if (!isSecondEmail(message, first) || !first?.providerThreadId) return {};
  return {
    threadId: first.providerThreadId,
    ...(first.rfcMessageId ? { inReplyTo: first.rfcMessageId } : {}),
  };
}

const keyBase = (message: MessageRow) =>
  (message.step !== null
    ? `pitch-${message.pitchId}-step-${message.step}`
    : `pitch-${message.pitchId}-reply-${message.id}`) +
  // After the candidate settled a send as "not there" the same text goes under a new key.
  (message.sendRound > 0 ? `-r${message.sendRound}` : '');

type MailContent = Omit<OutboundMail, 'idempotencyKey'>;

function mailFor(
  message: MessageRow,
  outreach: OutreachRow,
  extra: { attachments: MailAttachment[]; threadId?: string; inReplyTo?: string },
): MailContent {
  return {
    accountId: message.userId,
    mailboxId: message.mailboxId,
    fromName: outreach.pageCandidateName,
    to: [message.toEmail],
    cc: message.ccEmail ? [message.ccEmail] : [],
    subject: message.subject ?? '',
    bodyText: message.body ?? '',
    attachments: extra.attachments,
    ...(extra.threadId ? { threadId: extra.threadId } : {}),
    ...(extra.inReplyTo ? { inReplyTo: extra.inReplyTo } : {}),
  };
}

/** The files of a pitch that has gone, for the same email to somebody else. Never without them. */
async function storedFiles(message: MessageRow, outreach: OutreachRow): Promise<MailAttachment[]> {
  try {
    const documents = await getPitchDocuments(message.userId, message.pitchId);
    if (!documents) throw new Error('The documents of a sent pitch are missing.');
    return await attachmentsFrom(documents, outreach.pageCandidateName);
  } catch (error) {
    getLogger().error('outreach.files_not_made', { messageId: message.id, err: error });
    throw new Refusal(SEND_MESSAGES.files);
  }
}

/**
 * Step 1 for a message that is waiting: read the approval again under the locks, check
 * everything that must hold at the moment of sending, and commit to sending exactly this
 * mail. Throws a Refusal (or an error with a sentence for the candidate) when it may not go.
 */
async function commitToSend(
  tx: DbOrTx,
  message: MessageRow,
  outreach: OutreachRow,
  now: Date,
): Promise<OutboundMail> {
  // Every kind of message: a hold that starts now waits until this is decided.
  if (!(await mayPitchTo(tx, message.pitchId))) throw new Refusal(PITCH_ON_HOLD);
  if ((await assertMailReady(message.userId)) !== message.mailboxId) {
    throw new Refusal(SEND_MESSAGES.otherMailbox);
  }
  await assertSameMailbox(tx, message, message.mailboxId);
  let content: MailContent;
  if (message.kind === 'first') {
    // The pitch's own approval is read again now, inside this transaction: the pitch row
    // stays locked until the send has been committed to, so no edit can land in between.
    const approved = await getApprovedPitch(message.userId, message.pitchId, tx);
    if (!approved) throw new Refusal(SEND_MESSAGES.notApproved);
    const same =
      approved.hash === message.approvedHash &&
      approved.content.subject.slice(0, 300) === message.subject &&
      firstBody(approved.content.body, outreach.pageToken) === message.body &&
      approved.content.to.email === message.toEmail &&
      (approved.content.cc?.email ?? null) === message.ccEmail;
    if (!same) throw new Refusal(SEND_MESSAGES.changed);
    let attachments: MailAttachment[];
    try {
      attachments = await attachmentsFrom(
        documentsOf(approved.content),
        outreach.pageCandidateName,
      );
    } catch (error) {
      getLogger().error('outreach.files_not_made', { messageId: message.id, err: error });
      throw new Refusal(SEND_MESSAGES.files);
    }
    content = mailFor(message, outreach, { attachments });
  } else {
    if (!message.approvedHash || messageHash(message) !== message.approvedHash) {
      throw new Refusal(SEND_MESSAGES.changed);
    }
    content = mailFor(message, outreach, {
      attachments: message.carriesFiles ? await storedFiles(message, outreach) : [],
      ...(await threadFor(message)),
    });
  }
  await assertMaySend(tx, message, now);

  const sendHash = mailHash(content);
  // The fingerprint is part of the key: different text can never be the same send.
  const sendKey = `${keyBase(message)}-${sendHash.slice(0, 16)}`;
  if (message.kind === 'first') {
    await lockPitchForSend(message.userId, message.pitchId, now, tx);
  }
  await updateMessage(tx, message.id, {
    status: 'sending',
    sendKey,
    sendHash,
    sendStartedAt: now,
    failure: null,
  });
  return { ...content, idempotencyKey: sendKey };
}

/**
 * Step 1 for a message already committed to: build the same mail again from what is
 * stored. Null when it no longer comes out the same, which nothing should be able to cause;
 * then nothing is handed over and the message stays as it is.
 */
async function rebuildMail(
  message: MessageRow,
  outreach: OutreachRow,
): Promise<OutboundMail | null> {
  let content: MailContent;
  if (message.kind === 'first') {
    const documents = await getPitchDocuments(message.userId, message.pitchId);
    if (!documents) return null;
    // Committed to before the files became PDFs: the mailbox may already have that very mail.
    const before = mailFor(message, outreach, { attachments: plainAttachmentsFrom(documents) });
    if (message.sendKey && mailHash(before) === message.sendHash) {
      return { ...before, idempotencyKey: message.sendKey };
    }
    try {
      content = mailFor(message, outreach, {
        attachments: await attachmentsFrom(documents, outreach.pageCandidateName),
      });
    } catch (error) {
      getLogger().error('outreach.files_not_made', { messageId: message.id, err: error });
      return null;
    }
  } else {
    try {
      content = mailFor(message, outreach, {
        attachments: message.carriesFiles ? await storedFiles(message, outreach) : [],
        ...(await threadFor(message)),
      });
    } catch {
      return null;
    }
  }
  if (!message.sendKey || mailHash(content) !== message.sendHash) return null;
  return { ...content, idempotencyKey: message.sendKey };
}

const recipientText = (message: MessageRow) =>
  `To ${message.toName ? `${message.toName} (${message.toEmail})` : message.toEmail}${
    message.ccEmail ? `, CC ${message.ccEmail}` : ''
  }`;

/**
 * Step 3: everything that follows from a message the mailbox has, or that the candidate says
 * it has. Safe to run twice.
 */
export async function recordSent(messageId: number): Promise<void> {
  await inTransaction(async (tx) => {
    const message = await lockMessage(tx, messageId);
    if (!message || message.status !== 'sending') return;
    const at = message.handedAt ?? (message.settledAt ? message.sendStartedAt : null);
    if (!at) return;
    await updateMessage(tx, messageId, { status: 'sent', sentAt: at, failure: null });
    const event = { pitchId: message.pitchId, userId: message.userId, occurredAt: at };
    if (message.kind !== 'first') {
      await insertEvent(tx, {
        ...event,
        kind: message.kind === 'reply' ? 'reply_sent' : 'follow_up_sent',
        detail: recipientText(message),
        messageId,
      });
      return;
    }
    // Read while the pitch is still held: these are the recipients approved with this email.
    // None when the company was put on hold while the email was on its way.
    const followUps = (await mayPitchTo(tx, message.pitchId))
      ? await getApprovedFollowUps(message.userId, message.pitchId, tx)
      : [];
    await markPitchSent(message.userId, message.pitchId, at, tx);
    await updateOutreach(tx, message.pitchId, {
      stage: 'sent',
      stageChangedAt: at,
      pagePublishedAt: at,
    });
    await insertEvent(tx, { ...event, kind: 'sent', detail: recipientText(message), messageId });
    for (const [index, next] of followUps.entries()) {
      const planned = await insertMessage(tx, {
        pitchId: message.pitchId,
        userId: message.userId,
        kind: 'follow_up',
        step: index + 1,
        status: 'planned',
        dueAt: new Date(at.getTime() + next.afterDays * DAY_MS),
        recipientType: next.type,
        toName: next.fullName,
        toEmail: next.email,
      });
      if (planned) {
        await insertEvent(tx, {
          ...event,
          kind: 'follow_up_planned',
          detail: `To ${next.fullName ?? next.email}, due ${freeDay(planned.dueAt as Date)}`,
          messageId: planned.id,
        });
      }
    }
  });
}

/**
 * The send job. Acts on a message that is waiting to be sent or part-way through; re-reads
 * the approval; checks the do-not-contact list and the limits again; hands the mailbox a
 * key that is the same on every try; and records the result. A refusal ends as "failed"
 * with a sentence for the candidate. A mailbox error is thrown so the job is tried again,
 * until the last try. "Failed" is only ever written while it is certain nothing went.
 */
export async function runSend(
  messageId: number,
  options: { now?: Date; finalAttempt?: boolean } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const seen = await loadMessage(messageId);
  if (!seen || (seen.status !== 'queued' && seen.status !== 'sending')) return;
  // They deleted their account while this waited. It is erased with the rest.
  if (!(await isAccountOpen(seen.userId))) return;
  const log = getLogger().child({ messageId, pitchId: seen.pitchId });

  /**
   * Nothing went: say so. `from` is the status this is true for. A message the mailbox
   * has taken is never touched here (and the database refuses it too).
   */
  const notSent = async (
    from: 'queued' | 'sending',
    to: 'failed' | 'queued',
    reason?: string,
    key?: string | null,
  ) => {
    await inTransaction(async (tx) => {
      const message = await lockMessage(tx, messageId);
      if (!message || message.status !== from || message.handedAt || message.settledAt) return;
      if (key !== undefined && message.sendKey !== key) return;
      await updateMessage(tx, messageId, {
        status: to,
        failure: to === 'failed' ? (reason ?? SEND_MESSAGES.refused).slice(0, 300) : null,
        sendKey: null,
        sendHash: null,
        sendStartedAt: null,
      });
      if (message.kind === 'first') {
        await releasePitchSendLock(message.userId, message.pitchId, tx);
      }
      if (to === 'failed') {
        await eraseIfOrphaned(tx, message);
        await insertEvent(tx, {
          pitchId: message.pitchId,
          userId: message.userId,
          kind: 'send_failed',
          messageId,
          occurredAt: now,
        });
      }
    });
    if (to === 'failed') log.warn('outreach.send_refused');
  };

  if (seen.status === 'queued') {
    const waited = now.getTime() - (seen.queuedAt ?? seen.updatedAt).getTime();
    if (waited > SEND_QUEUE_MAX_HOURS * 60 * 60 * 1000) {
      return notSent('queued', 'failed', SEND_MESSAGES.expired);
    }
    if (seen.kind === 'follow_up') {
      // A reply may have come in since the last look: read the threads before writing again.
      // If one has, this follow-up is cancelled here and the job finds nothing to send.
      try {
        await checkReplies(seen.pitchId, { now });
      } catch (error) {
        if (!options.finalAttempt) throw error;
        return notSent(
          'queued',
          'failed',
          'We could not check for a reply before sending this, so nothing was sent. Try again.',
        );
      }
    }
  }

  // Step 1: commit to the send, or pick up one already committed to.
  let step: { mail: OutboundMail | null; isHanded: boolean; key: string | null } | null;
  try {
    step = await inTransaction(async (tx) => {
      const message = await lockMessage(tx, messageId);
      if (!message) return null;
      const outreach = await loadOutreach(message.pitchId, tx);
      if (message.status === 'sending') {
        const key = message.sendKey;
        // Already with the mailbox, or settled by the candidate: only step 3 is missing.
        if (message.handedAt || message.settledAt) return { mail: null, isHanded: true, key };
        const mail = outreach ? await rebuildMail(message, outreach) : null;
        return { mail, isHanded: false, key };
      }
      if (message.status !== 'queued') return null;
      if (!outreach) throw new Refusal(SEND_MESSAGES.notApproved);
      const mail = await commitToSend(tx, message, outreach, now);
      return { mail, isHanded: false, key: mail.idempotencyKey };
    });
  } catch (error) {
    // Nothing has been handed over: the transaction that would have committed to it failed.
    if (error instanceof Refusal) return notSent('queued', 'failed', error.message);
    if (error instanceof AppError && error.code !== 'internal') {
      return notSent('queued', 'failed', error.message);
    }
    if (options.finalAttempt) {
      log.error('outreach.send_failed', { err: error });
      return notSent('queued', 'failed', SEND_MESSAGES.refused);
    }
    throw error;
  }
  if (!step) return;

  // Step 2: hand it over, and write that down before anything else.
  if (!step.isHanded) {
    // While the mailbox was being asked the candidate may have settled this send and started
    // another. What this job learned is about its own key only.
    const { key } = step;
    const isOurs = (message: MessageRow | null): message is MessageRow =>
      message?.status === 'sending' &&
      !message.handedAt &&
      !message.settledAt &&
      message.sendKey === key;
    const unknown = async (error: unknown) => {
      await inTransaction(async (tx) => {
        const message = await lockMessage(tx, messageId);
        if (isOurs(message)) {
          await updateMessage(tx, messageId, { failure: SEND_MESSAGES.unknown });
        }
      });
      log.error('outreach.send_unconfirmed', { err: error });
      // Not the last try: the job comes back and asks the mailbox again under the same key.
      // On the last try the recurring look takes over. Either way nothing is re-sent blind.
      if (!options.finalAttempt) throw error;
    };
    if (!step.mail) {
      return unknown(new Error('The stored message no longer matches what was committed to.'));
    }
    let sent: SentMail;
    try {
      sent = await getPorts().mail.send(step.mail);
    } catch (error) {
      if (error instanceof MailDeliveryUnknownError) return unknown(error);
      // Any other error is the mailbox saying it does not have the message.
      if (error instanceof MailNotConnectedError) {
        const state = await mailState(seen.userId);
        const why =
          state.state === 'needs_reconnect'
            ? SEND_MESSAGES.needsReconnect
            : SEND_MESSAGES.notConnected;
        return notSent('sending', 'failed', why, key);
      }
      // Trying again at once would be refused the same way.
      if (error instanceof MailRefusedError) {
        return notSent('sending', 'failed', SEND_MESSAGES.refusedByRule, key);
      }
      if (options.finalAttempt) {
        log.error('outreach.send_failed', { err: error });
        return notSent('sending', 'failed', SEND_MESSAGES.refused, key);
      }
      await notSent('sending', 'queued', undefined, key);
      throw error;
    }
    await inTransaction(async (tx) => {
      const message = await lockMessage(tx, messageId);
      if (!isOurs(message)) return;
      await updateMessage(tx, messageId, {
        handedAt: now,
        providerMessageId: sent.messageId,
        providerThreadId: sent.threadId,
        rfcMessageId: sent.rfcMessageId,
        failure: null,
      });
    });
  }

  // Step 3. If this fails the job is tried again and finds the message handed over.
  await recordSent(messageId);
  log.info('outreach.sent');
}
