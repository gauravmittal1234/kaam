import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { readVoiceIntro } from '@/modules/profile';
import type { HiringActor } from './access';
import {
  cancelInterviewsOf,
  companyOwnsRole,
  countMessagesSince,
  countNotesSince,
  countStageEventsSince,
  insertMessage,
  insertNote,
  insertStageEvent,
  loadAttention,
  loadCompanyApplication,
  loadMessages,
  loadNotes,
  loadRoleApplications,
  lockCompanyApplication,
  markSeen,
  updateStage,
} from './application-queries';
import { notifyCandidateOfApplication } from './notify';
import { inTransaction, lockKey } from './queries';
import { listCompanyRoles, type CompanyRoleSummary } from './roles';
import { assertNotOnHold, lockActorCompany, mayReadApplicants } from './standing';
import {
  APPLICATION_STAGES,
  type ApplicationSource,
  type ApplicationStage,
  type MessageSide,
} from './schema';
import {
  CANDIDATE_VISIBLE_STAGES,
  CLOSED_STAGES,
  MESSAGE_LIMIT,
  NOTES_PER_DAY,
  NOTE_LIMIT,
  STAGE_NOTICES_PER_DAY,
  THREAD_MESSAGES_PER_DAY,
} from './types';

/**
 * Applications as a verified hiring user sees and handles them. Every function takes the
 * `HiringActor` the guard made and touches only that company's records: another company's
 * application is "not found" here, exactly like one that does not exist.
 *
 * While the company is on hold every function here refuses, but for closing an application.
 *
 * A hiring user sees what the candidate sent and nothing else. There is no way to list,
 * search, sort or filter candidates other than by the role they applied to.
 */

const NOT_FOUND = 'That application was not found.';
const DAY_MS = 24 * 60 * 60 * 1000;

export const textSchema = (limit: number, what: string) =>
  z
    .string({ message: `Write ${what} first.` })
    .transform((value) =>
      value
        .replace(/\r\n?/g, '\n')

        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .trim(),
    )
    .pipe(
      z.string().min(1, `Write ${what} first.`).max(limit, `Keep it under ${limit} characters.`),
    );

export function parseText(value: unknown, limit: number, what: string): string {
  const parsed = textSchema(limit, what).safeParse(value);
  if (!parsed.success)
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the text.');
  return parsed.data;
}

export interface ApplicationSummary {
  applicationId: number;
  candidateName: string;
  stage: ApplicationStage;
  source: ApplicationSource;
  receivedAt: Date;
  stageChangedAt: Date;
  noteCount: number;
  /** Messages from the candidate nobody at the company has opened yet. */
  unreadFromCandidate: number;
}

export interface NoteView {
  id: number;
  authorName: string;
  isYours: boolean;
  /** Written by a hiring user. Show as text only. */
  body: string;
  createdAt: Date;
}

export interface ThreadMessage {
  id: number;
  side: MessageSide;
  senderName: string;
  /** Untrusted text. Show as text only. */
  body: string;
  sentAt: Date;
  /** Written by the other side and not opened yet by the side now reading. */
  isUnread: boolean;
}

/** One application as a hiring user sees it. This is the whole of it. */
export interface ApplicationDetail {
  applicationId: number;
  roleId: number;
  roleTitle: string;
  roleIsOpen: boolean;
  candidateName: string;
  stage: ApplicationStage;
  stageChangedAt: Date;
  source: ApplicationSource;
  receivedAt: Date;
  /** The candidate's own approved text. Untrusted: show as text only. */
  emailSubject: string;
  emailBody: string;
  caseStudyTitle: string | null;
  caseStudyBody: string;
  resumeBody: string;
  hasVoiceIntro: boolean;
  notes: NoteView[];
  hasOlderNotes: boolean;
  messages: ThreadMessage[];
  hasOlderMessages: boolean;
  /** Set when older ones than the newest are shown. */
  paged: OlderThan;
}

/** Where a longer list continues: show what came before this note or message. */
export interface OlderThan {
  notesBefore?: number;
  messagesBefore?: number;
}

export function threadFor(
  rows: Awaited<ReturnType<typeof loadMessages>>['rows'],
  reader: MessageSide,
  candidateName: string,
): ThreadMessage[] {
  return rows.map((row) => ({
    id: row.id,
    side: row.side,
    senderName: row.side === 'hiring' ? (row.hiringSenderName ?? 'Hiring team') : candidateName,
    body: row.body,
    sentAt: row.sentAt,
    isUnread: row.side !== reader && row.seenAt === null,
  }));
}

/** The applications for one role of the caller's company. Null when the role is not theirs. */
export async function listRoleApplications(
  actor: HiringActor,
  roleId: number,
): Promise<ApplicationSummary[] | null> {
  const mayRead = await mayReadApplicants(actor);
  if (!(await companyOwnsRole(actor.companyId, roleId))) return null;
  if (!mayRead) return [];
  return loadRoleApplications(actor.companyId, roleId);
}

/** One application of the caller's company, with its private notes and its thread. */
export async function getApplication(
  actor: HiringActor,
  applicationId: number,
  paged: OlderThan = {},
): Promise<ApplicationDetail | null> {
  if (!(await mayReadApplicants(actor))) return null;
  const row = await loadCompanyApplication(actor.companyId, applicationId);
  if (!row) return null;
  const [notes, messages] = await Promise.all([
    loadNotes(applicationId, paged.notesBefore),
    loadMessages(applicationId, paged.messagesBefore),
  ]);
  return {
    ...row,
    notes: notes.rows.map((note) => ({
      id: note.id,
      authorName: note.authorName ?? 'A colleague',
      isYours: note.authorUserId === actor.userId,
      body: note.body,
      createdAt: note.createdAt,
    })),
    hasOlderNotes: notes.hasOlder,
    messages: threadFor(messages.rows, 'hiring', row.candidateName),
    hasOlderMessages: messages.hasOlder,
    paged,
  };
}

async function locked(
  tx: DbOrTx,
  actor: HiringActor,
  applicationId: number,
  options: { isClosing?: boolean } = {},
) {
  const standing = await lockActorCompany(tx, actor);
  if (!options.isClosing) assertNotOnHold(standing);
  // A company nobody has reviewed has no applications.
  if (!standing.isReviewed && !standing.isOnHold) throw errors.notFound(NOT_FOUND);
  const row = await lockCompanyApplication(tx, actor.companyId, applicationId);
  if (!row) throw errors.notFound(NOT_FOUND);
  return row;
}

/**
 * Move an application to another stage. When it is a stage the candidate should know
 * about, it goes on their tracker and they get a notice, both in our words.
 *
 * Closing the application ends its interviews with it, so nobody prepares for a call that
 * will not happen. Opening it again does not bring them back. A company on hold can still
 * tell a candidate that it is not moving forward, so nobody is left waiting.
 */
export async function moveStage(
  actor: HiringActor,
  applicationId: number,
  stage: unknown,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const parsed = z.enum(APPLICATION_STAGES).safeParse(stage);
  if (!parsed.success) throw errors.validation('Choose one of the stages.');
  const to = parsed.data;
  const tell = await inTransaction(async (tx) => {
    const row = await locked(tx, actor, applicationId, {
      isClosing: to === 'not_moving_forward',
    });
    if (row.stage === to) return null;
    await updateStage(tx, applicationId, to, now);
    const visible = CANDIDATE_VISIBLE_STAGES.includes(to);
    // Every move is on the tracker. Only the first few of a day are emailed about.
    const told = visible
      ? await countStageEventsSince(tx, applicationId, new Date(now.getTime() - DAY_MS))
      : 0;
    if (visible) await insertStageEvent(tx, applicationId, to, now);
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'application.stage_changed',
        subjectType: 'application',
        subjectId: applicationId,
        detail: { from: row.stage, to },
      },
      tx,
    );
    const ended = CLOSED_STAGES.includes(to)
      ? await cancelInterviewsOf(tx, applicationId, now)
      : [];
    for (const { id } of ended) {
      await recordAudit(
        {
          actorUserId: actor.userId,
          action: 'interview.cancelled',
          subjectType: 'interview',
          subjectId: id,
          detail: { side: 'hiring', because: 'application_closed' },
        },
        tx,
      );
    }
    // An interview that is off is always news, however many emails went today.
    return ended.length > 0 || (visible && told < STAGE_NOTICES_PER_DAY)
      ? {
          candidateUserId: row.candidateUserId,
          pitchId: row.pitchId,
          interview: ended.some((each) => each.startsAt)
            ? INTERVIEW_OFF
            : ended.length
              ? TIMES_OFF
              : '',
        }
      : null;
  });
  if (tell) {
    await notifyCandidateOfApplication(tell.candidateUserId, {
      subject: 'an update on one of your applications',
      body: `A hiring team has updated one of your applications. ${tell.interview}Open your tracker to see where it stands.`,
      path: `/tracker/${tell.pitchId}`,
    });
  }
}

const INTERVIEW_OFF =
  'The interview planned with them will not go ahead, so you do not need to prepare for it or join. Thank you for the time you gave it. ';
const TIMES_OFF =
  'The interview times they offered no longer stand, so you do not need to choose one. ';

/** Add a note. Notes are for verified hiring users of this company only; candidates never see them. */
export async function addNote(
  actor: HiringActor,
  applicationId: number,
  body: unknown,
  options: { now?: Date } = {},
): Promise<{ noteId: number }> {
  const now = options.now ?? new Date();
  const text = parseText(body, NOTE_LIMIT, 'a note');
  return inTransaction(async (tx) => {
    await lockKey(tx, `hiring-notes:${actor.userId}`);
    await locked(tx, actor, applicationId);
    if (
      (await countNotesSince(tx, actor.userId, new Date(now.getTime() - DAY_MS))) >= NOTES_PER_DAY
    ) {
      throw errors.rateLimited('You have written a great many notes today. Try again tomorrow.');
    }
    const noteId = await insertNote(
      tx,
      { applicationId, authorUserId: actor.userId, body: text },
      now,
    );
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'application.note_added',
        subjectType: 'application',
        subjectId: applicationId,
      },
      tx,
    );
    return { noteId };
  });
}

export async function assertUnderMessageLimit(
  tx: DbOrTx,
  userId: number,
  now: Date,
): Promise<void> {
  // One at a time per person, so messages sent together cannot slip past the limit.
  await lockKey(tx, `application-messages:${userId}`);
  const used = await countMessagesSince(tx, userId, new Date(now.getTime() - DAY_MS));
  if (used >= THREAD_MESSAGES_PER_DAY) {
    throw errors.rateLimited(
      `You have sent ${THREAD_MESSAGES_PER_DAY} messages in the last 24 hours, which is the limit. Try again tomorrow.`,
    );
  }
}

/**
 * Write to the candidate inside Rolish. The message is stored here and shown in the
 * candidate's Messages; no email goes out in the hiring user's name. The candidate gets
 * a notice that says only that a message is waiting.
 */
export async function sendHiringMessage(
  actor: HiringActor,
  applicationId: number,
  body: unknown,
  options: { now?: Date } = {},
): Promise<{ messageId: number }> {
  const now = options.now ?? new Date();
  const text = parseText(body, MESSAGE_LIMIT, 'a message');
  const sent = await inTransaction(async (tx) => {
    await assertUnderMessageLimit(tx, actor.userId, now);
    const row = await locked(tx, actor, applicationId);
    const messageId = await insertMessage(
      tx,
      { applicationId, senderUserId: actor.userId, senderSide: 'hiring', body: text },
      now,
    );
    // Writing back means the company has read what came before.
    await markSeen(tx, applicationId, 'hiring', now);
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'application.message_sent',
        subjectType: 'application',
        subjectId: applicationId,
        detail: { side: 'hiring' },
      },
      tx,
    );
    return { messageId, candidateUserId: row.candidateUserId };
  });
  await notifyCandidateOfApplication(sent.candidateUserId, {
    subject: 'you have a message from a hiring team',
    body: 'A hiring team has written to you about one of your applications. Open Messages to read it and reply.',
    path: `/messages/hiring/${applicationId}`,
  });
  return { messageId: sent.messageId };
}

/** The company has opened the thread: what the candidate wrote counts as read. */
export async function markHiringThreadSeen(
  actor: HiringActor,
  applicationId: number,
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  await inTransaction(async (tx) => {
    await locked(tx, actor, applicationId);
    await markSeen(tx, applicationId, 'hiring', now);
  });
}

/** The voice intro the candidate included with this application, if any. Null for another company. */
export async function readApplicationVoice(
  actor: HiringActor,
  applicationId: number,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!(await mayReadApplicants(actor))) return null;
  const row = await inTransaction((tx) =>
    lockCompanyApplication(tx, actor.companyId, applicationId),
  );
  if (!row || row.voiceIntroId === null) return null;
  return readVoiceIntro(row.candidateUserId, row.voiceIntroId);
}

export interface AttentionItem {
  kind: 'new_application' | 'unanswered_message';
  applicationId: number;
  candidateName: string;
  roleId: number;
  roleTitle: string;
  at: Date;
}

export interface HiringHome {
  /** The company's roles, open first, each with real counts by stage. */
  roles: CompanyRoleSummary[];
  /** Threads where the candidate wrote last, then applications nobody has moved yet. */
  attention: AttentionItem[];
}

export async function getHiringHome(actor: HiringActor): Promise<HiringHome> {
  const [roles, { fresh, unanswered }] = await Promise.all([
    listCompanyRoles(actor),
    loadAttention(actor.companyId),
  ]);
  return {
    roles,
    attention: [
      ...unanswered.map((item) => ({ kind: 'unanswered_message' as const, ...item })),
      ...fresh.map((item) => ({ kind: 'new_application' as const, ...item })),
    ],
  };
}
