import { recordAudit } from '@/lib/audit';
import { inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { enqueueUnique } from '@/lib/jobs/queue';
import { getConversation, saveReplyDraft } from '@/modules/outreach';
import { assertCandidate } from './access';
import { NotetakerError } from './failure';
import { interviewNames, ownInterview } from './interviews';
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
  countMarks,
  changeSpeaker,
  changeWords,
  findWords,
  insertMark,
  linkSession,
  listAsked,
  loadGists,
  listMarks,
  markEdited,
  removeMark,
  setOthersName,
  type MarkRow,
  type PointInput,
  type SessionRow,
  type SessionStatus,
  type SummaryStatus,
} from './queries';
import { thankYouEmail } from '@/lib/thank-you';
import { MARKS_PER_SESSION, type MarkInput } from './page-contract';
import { buildTranscript, oneLine, type TranscriptEntry } from './transcript';

/** What the candidate sees of their own recordings. */

export interface NotesSummary {
  id: number;
  pitchId: number | null;
  companyName: string | null;
  roleTitle: string | null;
  mode: 'everyone' | 'mic_only';
  platform: SessionRow['platform'];
  source: SessionRow['source'];
  setting: SessionRow['setting'];
  startedAt: Date;
  endedAt: Date | null;
  status: Exclude<SessionStatus, 'deleting'>;
  summaryStatus: SummaryStatus;
  /** In a list: how many questions were asked, and the first next step. */
  asked?: number;
  next?: string | null;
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
  /** What the candidate calls the other side. */
  othersName: string | null;
  /** Their own notes, with the moment each was typed. */
  marks: MarkRow[];
  /** Words or speakers changed since the notes were written. */
  isEdited: boolean;
  bookedInterviewId: number | null;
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
    source: row.source,
    setting: row.setting,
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
  const gists = await loadGists(rows.map((row) => row.id));
  return rows.map((row) => ({ ...summaryOf(row, names), ...gists.get(row.id) }));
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
  const [names, chunks, segments, points, conversation, summaryLimitUntil, marks] =
    await Promise.all([
      interviewNames(userId),
      listChunks(sqlPool(), sessionId),
      listSegments(sessionId),
      listPoints(sessionId),
      row.pitchId === null ? null : getConversation(userId, row.pitchId),
      row.summaryStatus === 'failed' ? summaryLimitEnds(userId) : null,
      listMarks(sessionId),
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
    transcript: isWritten
      ? buildTranscript(segments, chunks, row.chunkSeconds, row.setting !== 'call')
      : [],
    points,
    summaryLimitUntil,
    thankYouText: row.thankYouText,
    canDraftReply: Boolean(row.thankYouText && conversation?.replyTo && !conversation.draft),
    othersName: row.othersName,
    marks,
    isEdited: row.editedAt !== null,
    bookedInterviewId: row.bookedInterviewId,
  };
}

const NOT_FOUND = 'Those notes were not found.';

/** Ask for the notes again after they failed, or after words or speakers were put right. The day's limit still counts. */
export async function retrySummary(userId: number, sessionId: number): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, `notetaker:${userId}`);
    const row = await lockSession(tx, sessionId, userId);
    if (!row || row.status === 'deleting') throw errors.notFound(NOT_FOUND);
    const isAgain = row.summaryStatus === 'ready' || row.summaryStatus === 'skipped';
    if (row.status !== 'ready' || !(row.summaryStatus === 'failed' || (isAgain && row.editedAt))) {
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

/** Change one recording of the caller's own, whose words are there. */
async function changeOwn(
  userId: number,
  sessionId: number,
  change: (tx: Sql, row: SessionRow) => Promise<void>,
  { isLive = false }: { isLive?: boolean } = {},
): Promise<void> {
  await assertCandidate(userId);
  await inSqlTransaction(async (tx) => {
    const row = await lockSession(tx, sessionId, userId);
    if (!row || row.status === 'deleting') throw errors.notFound(NOT_FOUND);
    if (!isLive && row.status !== 'ready') {
      throw errors.conflict('This is still being written up. Try again when it is ready.');
    }
    if (!isLive && row.summaryStatus === 'pending') {
      throw errors.conflict('The notes are being written. Change it when they are there.');
    }
    await change(tx, row);
  });
}

/** Add a note of their own, during the interview or after it. */
export async function addMark(userId: number, sessionId: number, mark: MarkInput): Promise<void> {
  await changeOwn(
    userId,
    sessionId,
    async (tx) => {
      if ((await countMarks(tx, sessionId)) >= MARKS_PER_SESSION) {
        throw errors.rateLimited(`One interview can have ${MARKS_PER_SESSION} notes of your own.`);
      }
      await insertMark(tx, sessionId, mark);
    },
    { isLive: true },
  );
}

export async function deleteMark(userId: number, sessionId: number, markId: number) {
  await changeOwn(userId, sessionId, (tx) => removeMark(tx, sessionId, markId), { isLive: true });
}

const NAME_CHARS = 80;
const cleanName = (name: string) => oneLine(name).slice(0, NAME_CHARS) || null;

/** Put sentences right. Only the words change: when and by whom they were said stays. */
export async function correctWords(
  userId: number,
  sessionId: number,
  sentences: { id: number; text: string }[],
): Promise<void> {
  const cleaned = sentences.map(({ id, text }) => ({ id, text: oneLine(text) }));
  if (cleaned.some(({ text }) => text === '' || text.length > 5000)) {
    throw errors.validation('A sentence needs some words, up to 5,000 characters.');
  }
  await changeOwn(userId, sessionId, async (tx) => {
    let isChanged = false;
    for (const { id, text } of cleaned) {
      if (await changeWords(tx, sessionId, id, text)) isChanged = true;
    }
    if (isChanged) await markEdited(tx, sessionId, new Date());
  });
}

/** Say who spoke these sentences: themselves, or somebody else with or without a name. */
export async function nameSpeaker(
  userId: number,
  sessionId: number,
  segmentIds: number[],
  speaker: { side: 'you' | 'others'; name: string | null },
): Promise<void> {
  const name = speaker.side === 'you' || !speaker.name ? null : cleanName(speaker.name);
  await changeOwn(userId, sessionId, async (tx) => {
    await changeSpeaker(tx, sessionId, segmentIds, { side: speaker.side, name });
    await markEdited(tx, sessionId, new Date());
  });
}

/** What to call everybody on the other side. Only how it reads: the notes do not change. */
export async function nameOthers(userId: number, sessionId: number, name: string): Promise<void> {
  await changeOwn(userId, sessionId, (tx) => setOthersName(tx, sessionId, cleanName(name)), {
    isLive: true,
  });
}

/** Put a recording with one of the caller's interviews, or with none. */
export async function linkNotes(
  userId: number,
  sessionId: number,
  interviewId: string | null,
): Promise<void> {
  await assertCandidate(userId);
  const link = interviewId
    ? await ownInterview(userId, interviewId).catch((error: unknown) => {
        if (error instanceof NotetakerError) throw errors.notFound('That interview was not found.');
        throw error;
      })
    : null;
  await changeOwn(
    userId,
    sessionId,
    (tx) =>
      linkSession(tx, sessionId, {
        pitchId: link?.pitchId ?? null,
        bookedInterviewId: link?.bookedInterviewId ?? null,
      }),
    { isLive: true },
  );
}

export interface FoundWords {
  sessionId: number;
  title: string | null;
  companyName: string | null;
  startedAt: Date;
  places: { source: 'said' | 'note' | 'mark'; atMs: number | null; text: string }[];
}
const FOUND_MOST = 60;
const PLACES_EACH = 4;

/** Look for words in everything the caller has: notes, their own notes and what was said. */
export async function searchNotes(userId: number, words: string): Promise<FoundWords[]> {
  await assertCandidate(userId);
  const wanted = oneLine(words).slice(0, 80);
  if (wanted.length < 2) return [];
  const [found, all] = await Promise.all([
    findWords(userId, wanted, FOUND_MOST),
    listNotes(userId),
  ]);
  const by = new Map<number, FoundWords>();
  for (const { sessionId, source, atMs, text } of found) {
    const notes = all.find((each) => each.id === sessionId);
    if (!notes) continue;
    const entry = by.get(sessionId) ?? {
      sessionId,
      title: notes.roleTitle,
      companyName: notes.companyName,
      startedAt: notes.startedAt,
      places: [],
    };
    if (entry.places.length < PLACES_EACH) entry.places.push({ source, atMs, text });
    by.set(sessionId, entry);
  }
  return [...by.values()];
}

export interface AskedQuestion {
  sessionId: number;
  pitchId: number | null;
  companyName: string | null;
  roleTitle: string | null;
  startedAt: Date;
  atMs: number;
  text: string;
}

/** The questions the caller was really asked, for preparing and practising the next one. */
export async function listAskedQuestions(
  userId: number,
  { most = 40 }: { most?: number } = {},
): Promise<AskedQuestion[]> {
  await assertCandidate(userId);
  const [rows, names] = await Promise.all([listAsked(userId, most), interviewNames(userId)]);
  // The same question from two rounds is one to practise.
  const seen = new Set<string>();
  const once = rows.filter(({ text }) => {
    const key = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
    return !seen.has(key) && seen.add(key);
  });
  return once.map(({ bookedInterviewId, ...row }) => {
    const interview = names({ pitchId: row.pitchId, bookedInterviewId });
    return {
      ...row,
      companyName: interview?.companyName ?? null,
      roleTitle: interview?.roleTitle ?? null,
    };
  });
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
