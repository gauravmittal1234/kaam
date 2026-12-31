import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import type { SharedFacts } from '@/lib/shared-facts';
import { enqueueIn } from '@/lib/jobs/queue';
import { readVoiceIntro } from '@/modules/profile';
import type { HiringActor } from './access';
import {
  companyOwnsRole,
  countMessagesSince,
  countNotesSince,
  countStageEventsSince,
  deleteUntoldEvent,
  hasStageEvent,
  loadHeldNotice,
  insertMessage,
  insertNote,
  updateOwnNote,
  insertStageEvent,
  loadDeclineNotes,
  loadCompanyApplication,
  loadMessages,
  loadNotes,
  loadRoleApplications,
  lockCompanyApplication,
  markSeen,
  updateStage,
} from './application-queries';
import type { ApplicationState } from './next-move';
import { notifyCandidateOfApplication } from './notify';
import { inTransaction, lockKey } from './queries';
import { callOffInterviews } from './together';
import { loadAnswers, type AnswerView } from './questions';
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
  DECLINE_NOTE_LIMIT,
  STAGE_NOTICE,
  STAGE_NOTICES_PER_DAY,
  THREAD_MESSAGES_PER_DAY,
  UNDO_SECONDS,
} from './types';

/**
 * Applications as a verified hiring user sees and handles them. Every function takes the
 * `HiringActor` the guard made and touches only that company's records: another company's
 * application is "not found" here, exactly like one that does not exist.
 *
 * While the company is on hold every function here refuses, but for closing an application.
 *
 * A hiring user sees what the candidate sent and nothing else. Lists across roles are in
 * `inbox.ts`: people who applied to this company, by role and stage, and nobody else.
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
  /** Its author has changed the words since. */
  isChanged: boolean;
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
  /** What decides whose turn it is (see `next-move.ts`). */
  state: ApplicationState;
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
  /** What they ticked to share when they applied. */
  shared: SharedFacts;
  /** What they answered to the role's questions, as they were asked then. */
  answers: AnswerView[];
  notes: NoteView[];
  hasOlderNotes: boolean;
  /** What the team wrote to them with a decline, whoever pressed it. */
  declineNotes: { id: number; text: string; at: Date }[];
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
  options: { now?: Date } = {},
): Promise<ApplicationDetail | null> {
  if (!(await mayReadApplicants(actor))) return null;
  const found = await loadCompanyApplication(
    actor.companyId,
    applicationId,
    options.now ?? new Date(),
  );
  if (!found) return null;
  const { isUnanswered, interview, offer, ...row } = found;
  const [answers, declineNotes, notes, messages] = await Promise.all([
    loadAnswers({ companyId: actor.companyId }, [applicationId]),
    loadDeclineNotes(applicationId),
    loadNotes(applicationId, paged.notesBefore),
    loadMessages(applicationId, paged.messagesBefore),
  ]);
  return {
    ...row,
    state: { stage: row.stage, isUnanswered, interview, offer },
    answers: answers.get(applicationId) ?? [],
    notes: notes.rows.map((note) => ({
      id: note.id,
      authorName: note.authorName ?? 'A colleague',
      isYours: note.authorUserId === actor.userId,
      body: note.body,
      createdAt: note.createdAt,
      isChanged: note.isChanged,
    })),
    hasOlderNotes: notes.hasOlder,
    declineNotes,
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
 *
 * With `isUndoable` the candidate hears of it a few seconds later: until then nothing of theirs
 * shows it, and `undoStageMove` takes it back as if it had not been. A move that cancels an
 * interview is told at once, because the interview is gone at once.
 */
export async function moveStage(
  actor: HiringActor,
  applicationId: number,
  stage: unknown,
  options: { now?: Date; isUndoable?: boolean; note?: unknown } = {},
): Promise<StageMove> {
  const now = options.now ?? new Date();
  const parsed = z.enum(APPLICATION_STAGES).safeParse(stage);
  if (!parsed.success) throw errors.validation('Choose one of the stages.');
  const to = parsed.data;
  const note = declineNoteFor(to, options.note);
  const { tell, move } = await inTransaction(async (tx) => {
    const row = await locked(tx, actor, applicationId, {
      isClosing: to === 'not_moving_forward',
    });
    const nothing = { tell: null, move: { from: row.stage, isUndoable: false } };
    if (row.stage === to) return nothing;
    await updateStage(tx, applicationId, to, now);
    const visible = CANDIDATE_VISIBLE_STAGES.includes(to);
    // Every move is on the tracker. Only the first few of a day are emailed about.
    const told = visible
      ? await countStageEventsSince(tx, applicationId, new Date(now.getTime() - DAY_MS))
      : 0;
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
    const off = CLOSED_STAGES.includes(to)
      ? await callOffInterviews(tx, applicationId, actor.userId, 'application_closed', now)
      : null;
    const isHeld = options.isUndoable === true && !off?.notice;
    const at = isHeld ? new Date(now.getTime() + UNDO_SECONDS * 1000) : now;
    // Back to New before they were told is the same as never having moved.
    if (!visible) await deleteUntoldEvent(tx, applicationId, row.stage, now);
    const eventId = visible ? await insertStageEvent(tx, applicationId, to, at, note) : null;
    const move = { from: row.stage, isUndoable: isHeld };
    if (isHeld) {
      if (eventId !== null && told < STAGE_NOTICES_PER_DAY) {
        await enqueueIn(tx, STAGE_NOTICE_JOB, { eventId }, { runAt: at });
      }
      return { tell: null, move };
    }
    // An interview that is off is always news, however many emails went today.
    if (!off?.notice && !(visible && told < STAGE_NOTICES_PER_DAY)) return { tell: null, move };
    const { candidateUserId, pitchId } = row;
    return { tell: { candidateUserId, pitchId, note, interview: off?.notice ?? '' }, move };
  });
  if (tell) await sendStageNotice(tell);
  return move;
}

/** The team's own line for the candidate. Only a decline carries one, and it can be left out. */
function declineNoteFor(to: ApplicationStage, value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (to !== 'not_moving_forward') {
    throw errors.validation('Only a decline carries a line of your own.');
  }
  if (typeof value === 'string' && value.trim() === '') return null;
  return parseText(value, DECLINE_NOTE_LIMIT, 'your line').replace(/\s+/g, ' ');
}

/** What a move of an application came to. */
export interface StageMove {
  from: ApplicationStage;
  /** The candidate has not been told yet: `undoStageMove` still works for a few seconds. */
  isUndoable: boolean;
}

/** Job kind. The handler is registered in ./jobs.ts. */
export const STAGE_NOTICE_JOB = 'hiring.stage_notice';

const sendStageNotice = (tell: {
  candidateUserId: number;
  pitchId: number;
  note: string | null;
  interview?: string;
}) =>
  notifyCandidateOfApplication(tell.candidateUserId, {
    subject: 'an update on one of your applications',
    body: [
      `A hiring team has updated one of your applications. ${tell.interview ?? ''}`.trim(),
      // Their own words only with the news they belong to, exactly as the team saw them.
      ...(tell.note ? [`${STAGE_NOTICE.not_moving_forward}\n\nThey wrote: “${tell.note}”`] : []),
      'Open your tracker to see where it stands.',
    ].join(tell.note ? '\n\n' : ' '),
    path: `/tracker/${tell.pitchId}`,
  });

/** The email about a move that was held for a moment, unless it was taken back. */
export async function sendHeldStageNotice(eventId: number): Promise<void> {
  const tell = await loadHeldNotice(eventId);
  if (tell) await sendStageNotice(tell);
}

/**
 * Take back a move made with `isUndoable`, before the candidate was told. Nothing of it is left
 * for them to see. Refused once they have been told: then it is a new move, which they hear of.
 */
export async function undoStageMove(
  actor: HiringActor,
  applicationId: number,
  move: { from: unknown; to: unknown },
  options: { now?: Date } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  const parsed = z
    .object({ from: z.enum(APPLICATION_STAGES), to: z.enum(APPLICATION_STAGES) })
    .safeParse(move);
  if (!parsed.success) throw errors.validation('Choose one of the stages.');
  const { from, to } = parsed.data;
  await inTransaction(async (tx) => {
    const row = await locked(tx, actor, applicationId);
    // Only back to where it has been, so that no stage is ever reached without telling them.
    const wasThere = from === 'new' || (await hasStageEvent(tx, applicationId, from));
    if (row.stage !== to || from === to || !wasThere) {
      throw errors.conflict('This application has moved on since. Change its stage instead.');
    }
    if (
      CANDIDATE_VISIBLE_STAGES.includes(to) &&
      !(await deleteUntoldEvent(tx, applicationId, to, now))
    ) {
      throw errors.conflict('They have been told already. Change the stage instead.');
    }
    await updateStage(tx, applicationId, from, now);
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: 'application.stage_undone',
        subjectType: 'application',
        subjectId: applicationId,
        detail: { from: to, to: from },
      },
      tx,
    );
  });
}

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

/** Change the words of a note, or take it away: only whoever wrote it. */
export async function changeNote(
  actor: HiringActor,
  applicationId: number,
  noteId: number,
  /** Null takes it away. */
  body: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const change =
    body === null ? { deletedAt: now } : { body: parseText(body, NOTE_LIMIT, 'a note') };
  await inTransaction(async (tx) => {
    await locked(tx, actor, applicationId);
    const note = { id: noteId, applicationId, authorUserId: actor.userId };
    if (!(await updateOwnNote(tx, note, change, now))) {
      throw errors.notFound('That note was not found. Only whoever wrote a note can change it.');
    }
    await recordAudit(
      {
        actorUserId: actor.userId,
        action: body === null ? 'application.note_deleted' : 'application.note_changed',
        subjectType: 'application',
        subjectId: applicationId,
      },
      tx,
    );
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

/** The resume as the candidate sent it, for a file of it. Null for another company. */
export async function readApplicationResume(
  actor: HiringActor,
  applicationId: number,
): Promise<{ candidateName: string; resumeBody: string } | null> {
  if (!(await mayReadApplicants(actor))) return null;
  const row = await loadCompanyApplication(actor.companyId, applicationId, new Date());
  return row ? { candidateName: row.candidateName, resumeBody: row.resumeBody } : null;
}
