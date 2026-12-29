import { recordAudit } from '@/lib/audit';
import { inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { getConversation, saveReplyDraft } from '@/modules/outreach';
import { assertCandidate } from './access';
import { interviewNames } from './interviews';
import { NOTETAKER_SUMMARY_JOB } from './job-kinds';
import { DAY_MS, SUMMARIES_PER_DAY } from './limits';
import {
  listChunks,
  listPoints,
  listSegments,
  listSessions,
  loadFirstName,
  loadHasPlace,
  loadProfileName,
  loadSession,
  lockSession,
  setSummaryAttempts,
  setSummaryStatus,
  usageFreeAt,
  type PointInput,
  type SessionRow,
  type SessionStatus,
  type SummaryStatus,
} from './queries';
import { thankYouEmail } from '@/lib/thank-you';
import { buildTranscript, type TranscriptEntry } from './transcript';

/** What the candidate sees of their own recordings. */

export interface NotesSummary {
  id: number;
  pitchId: number | null;
  companyName: string | null;
  roleTitle: string | null;
  mode: 'everyone' | 'mic_only';
  platform: SessionRow['platform'];
  startedAt: Date;
  endedAt: Date | null;
  status: Exclude<SessionStatus, 'deleting'>;
  summaryStatus: SummaryStatus;
}

export interface ConsentView {
  noticeMode: 'told_participants' | 'mic_only';
  /** What "my voice only" rests on. Null otherwise, and where it was not asked yet. */
  micOnlyBasis: 'headphones' | 'told_participants' | null;
  confirmedAt: Date;
  receivedAt: Date;
  noticeVersion: number;
  isNoticeCopied: boolean;
  employerOverrideAt: Date | null;
}

export interface NotesView extends NotesSummary {
  finishReason: SessionRow['finishReason'];
  consent: ConsentView;
  /** Some audio is still in storage, whatever the status says. */
  hasAudio: boolean;
  /** Pieces written up, of those that arrived. */
  progress: { done: number; total: number };
  transcript: TranscriptEntry[];
  points: PointInput[];
  /** Set when the notes are not written and the daily limit is used up: when it ends. */
  summaryLimitUntil: Date | null;
  thankYouText: string | null;
  /** Someone wrote back and no reply is being written: the note can become the draft. */
  canDraftReply: boolean;
}

const summaryOf = (
  row: SessionRow,
  nameOf: Awaited<ReturnType<typeof interviewNames>>,
): NotesSummary => {
  const interview = nameOf(row);
  return {
    id: row.id,
    pitchId: row.pitchId,
    companyName: interview?.companyName ?? null,
    roleTitle: interview?.roleTitle ?? null,
    mode: row.mode,
    platform: row.platform,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    status: row.status as NotesSummary['status'],
    summaryStatus: row.summaryStatus,
  };
};

export async function listNotes(
  userId: number,
  filter: { pitchId?: number } = {},
): Promise<NotesSummary[]> {
  await assertCandidate(userId);
  const [rows, names] = await Promise.all([listSessions(userId, filter), interviewNames(userId)]);
  return rows.map((row) => summaryOf(row, names));
}

/** Whether they have a recording or a connected browser: they keep their way in. */
export async function hasNotesPlace(userId: number): Promise<boolean> {
  await assertCandidate(userId);
  return loadHasPlace(userId);
}

const summaryLimitEnds = (userId: number, tx: Sql = sqlPool()) =>
  usageFreeAt(tx, userId, 'summary', SUMMARIES_PER_DAY, { now: new Date(), ms: DAY_MS });

export async function getNotes(userId: number, sessionId: number): Promise<NotesView | null> {
  await assertCandidate(userId);
  const row = await loadSession(sessionId, userId);
  if (!row) return null;
  const [names, chunks, segments, points, conversation, summaryLimitUntil] = await Promise.all([
    interviewNames(userId),
    listChunks(sqlPool(), sessionId),
    listSegments(sessionId),
    listPoints(sessionId),
    row.pitchId === null ? null : getConversation(userId, row.pitchId),
    row.summaryStatus === 'failed' ? summaryLimitEnds(userId) : null,
  ]);
  const arrived = chunks.filter((chunk) => chunk.status !== 'missing');
  const isWritten = row.status === 'ready' || row.status === 'failed';
  return {
    ...summaryOf(row, names),
    finishReason: row.finishReason,
    consent: {
      noticeMode: row.noticeMode,
      micOnlyBasis: row.micOnlyBasis,
      confirmedAt: row.confirmedAt,
      receivedAt: row.consentReceivedAt,
      noticeVersion: row.noticeVersion,
      isNoticeCopied: row.isNoticeCopied,
      employerOverrideAt: row.employerPolicy === 'forbids' ? row.employerOverrideAt : null,
    },
    hasAudio: chunks.some((chunk) => chunk.storageKey !== null),
    progress: {
      done: arrived.filter((chunk) => ['transcribed', 'failed'].includes(chunk.status)).length,
      total: arrived.length,
    },
    transcript: isWritten ? buildTranscript(segments, chunks, row.chunkSeconds) : [],
    points,
    summaryLimitUntil,
    thankYouText: row.thankYouText,
    canDraftReply: Boolean(row.thankYouText && conversation?.replyTo && !conversation.draft),
  };
}

const NOT_FOUND = 'Those notes were not found.';

/** Ask for the notes again after they failed. The day's limit still counts. */
export async function retrySummary(userId: number, sessionId: number): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, `notetaker:${userId}`);
    const row = await lockSession(tx, sessionId, userId);
    if (!row || row.status === 'deleting') throw errors.notFound(NOT_FOUND);
    if (row.status !== 'ready' || row.summaryStatus !== 'failed') {
      throw errors.conflict('There is nothing to try again here.');
    }
    if (await summaryLimitEnds(userId, tx)) {
      throw errors.rateLimited(
        `Rolish writes notes up to ${SUMMARIES_PER_DAY} times in 24 hours, and you have used them. Reload this page to see when you can try again.`,
      );
    }
    await setSummaryAttempts(tx, sessionId, 0);
    await setSummaryStatus(tx, sessionId, 'pending');
  });
  await enqueueUnique(NOTETAKER_SUMMARY_JOB, { sessionId });
}

/**
 * Put the thank-you note into the reply draft of the conversation it belongs to. Nothing is
 * sent and nothing is approved: the draft waits on the messages page like any other.
 */
export async function draftThankYou(
  userId: number,
  sessionId: number,
  text: string,
): Promise<{ pitchId: number }> {
  await assertCandidate(userId);
  const row = await loadSession(sessionId, userId);
  if (!row) throw errors.notFound(NOT_FOUND);
  const body = text.trim();
  if (body === '' || body.length > 2000) {
    throw errors.validation('Write a note of up to 2,000 characters.');
  }
  const conversation = row.pitchId === null ? null : await getConversation(userId, row.pitchId);
  if (row.pitchId === null || !conversation?.replyTo) {
    throw errors.conflict('Nobody has written back about this role yet. Copy the note instead.');
  }
  if (conversation.draft) {
    throw errors.conflict('You already have a reply open for this role. Finish that one first.');
  }
  const from = (await loadProfileName(userId)) ?? (await loadFirstName(userId));
  await saveReplyDraft(userId, row.pitchId, {
    body: thankYouEmail(body, conversation.replyTo.name, from),
  });
  await recordAudit({
    actorUserId: userId,
    action: 'notetaker.thank_you_drafted',
    subjectType: 'notetaker_session',
    subjectId: sessionId,
  });
  return { pitchId: row.pitchId };
}
