import { first, sqlPool, type Sql } from '@/lib/db/tx';
import type { Asked } from './choose';
import {
  notesSchema,
  reviewSchema,
  type AnswerStatus,
  type AskedKind,
  type PracticeAnswer,
  type PracticeKind,
  type PracticeSession,
  type Review,
  type SessionStatus,
} from './types';

/** Every read is by the owner's id; the background job alone loads a session without one. */

interface SessionRow {
  id: number;
  user_id: number;
  prep_id: number | null;
  company_name: string | null;
  role_title: string | null;
  kind: PracticeKind;
  is_voice: boolean;
  status: SessionStatus;
  read_count: number;
  created_at: Date;
  finished_at: Date | null;
}
interface AnswerRow {
  id: number;
  practice_session_id: number;
  position: number;
  is_follow_up: boolean;
  question: string;
  question_kind: AskedKind;
  question_key: string;
  notes: unknown;
  status: AnswerStatus;
  body: string | null;
  is_spoken: boolean;
  seconds: number | null;
  is_corrected: boolean;
  review: unknown;
  replaced_at: Date | null;
}

const SESSION =
  's.id, s.user_id, s.prep_id, s.company_name, s.role_title, s.kind, s.is_voice, s.status, s.read_count, s.created_at, s.finished_at';
const ANSWER =
  'a.id, a.practice_session_id, a.position, a.is_follow_up, a.question, a.question_kind, a.question_key, a.notes, a.status, a.body, a.is_spoken, a.seconds, a.is_corrected, a.review, a.replaced_at';

function answerOf(row: AnswerRow): PracticeAnswer {
  const notes = notesSchema.safeParse(row.notes);
  const review = reviewSchema.safeParse(row.review);
  return {
    id: row.id,
    position: row.position,
    isFollowUp: row.is_follow_up,
    question: row.question,
    kind: row.question_kind,
    key: row.question_key,
    notes: notes.success ? notes.data : [],
    status: row.status,
    body: row.body,
    isSpoken: row.is_spoken,
    seconds: row.seconds,
    isCorrected: row.is_corrected,
    review: review.success ? review.data : null,
  };
}

function sessionOf(row: SessionRow, answers: AnswerRow[]): PracticeSession {
  return {
    id: row.id,
    prepId: row.prep_id,
    companyName: row.company_name,
    roleTitle: row.role_title,
    kind: row.kind,
    isVoice: row.is_voice,
    status: row.status,
    readCount: row.read_count,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    answers: answers.filter((answer) => answer.replaced_at === null).map(answerOf),
    earlier: answers.filter((answer) => answer.replaced_at !== null).map(answerOf),
  };
}

async function withAnswers(sessions: SessionRow[], db: Sql): Promise<PracticeSession[]> {
  if (sessions.length === 0) return [];
  const { rows } = await db.query<AnswerRow>(
    `SELECT ${ANSWER} FROM practice_answers a WHERE a.practice_session_id = ANY($1::int[])
     ORDER BY a.position, a.is_follow_up, a.id`,
    [sessions.map(({ id }) => id)],
  );
  return sessions.map((session) =>
    sessionOf(
      session,
      rows.filter((row) => row.practice_session_id === session.id),
    ),
  );
}

export async function loadOwn(
  userId: number,
  sessionId: number,
  db: Sql = sqlPool(),
): Promise<PracticeSession | null> {
  const { rows } = await db.query<SessionRow>(
    `SELECT ${SESSION} FROM practice_sessions s WHERE s.id = $1 AND s.user_id = $2`,
    [sessionId, userId],
  );
  return (await withAnswers(rows, db))[0] ?? null;
}

/** For the job only: whose it is comes with it. */
export async function loadForReview(
  sessionId: number,
): Promise<{ userId: number; session: PracticeSession } | null> {
  const { rows } = await sqlPool().query<SessionRow>(
    `SELECT ${SESSION} FROM practice_sessions s WHERE s.id = $1`,
    [sessionId],
  );
  const [session] = await withAnswers(rows, sqlPool());
  return session && rows[0] ? { userId: rows[0].user_id, session } : null;
}

export async function listOwn(userId: number, limit: number): Promise<PracticeSession[]> {
  const { rows } = await sqlPool().query<SessionRow>(
    `SELECT ${SESSION} FROM practice_sessions s WHERE s.user_id = $1
     ORDER BY s.created_at DESC, s.id DESC LIMIT $2`,
    [userId, limit],
  );
  return withAnswers(rows, sqlPool());
}

export async function countSessionsSince(
  userId: number,
  since: Date,
  db: Sql = sqlPool(),
): Promise<number> {
  const row = first(
    await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM practice_sessions WHERE user_id = $1 AND created_at > $2`,
      [userId, since],
    ),
  );
  return row?.count ?? 0;
}

export async function countAnswersSince(
  userId: number,
  since: Date,
  db: Sql = sqlPool(),
): Promise<number> {
  const row = first(
    await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM practice_answers a
       JOIN practice_sessions s ON s.id = a.practice_session_id
       WHERE s.user_id = $1 AND a.answered_at > $2`,
      [userId, since],
    ),
  );
  return row?.count ?? 0;
}

/** How often each question was put to them, so that the next practice brings others. */
export async function countAsked(userId: number, prepId: number | null) {
  const { rows } = await sqlPool().query<{ key: string; count: number }>(
    `SELECT a.question_key AS key, count(*)::int AS count FROM practice_answers a
     JOIN practice_sessions s ON s.id = a.practice_session_id
     WHERE s.user_id = $1 AND NOT a.is_follow_up AND a.replaced_at IS NULL
       AND (a.question_key LIKE 'bank:%' OR s.prep_id IS NOT DISTINCT FROM $2)
     GROUP BY a.question_key`,
    [userId, prepId],
  );
  return new Map(rows.map(({ key, count }) => [key, count]));
}

export async function insertSession(
  tx: Sql,
  input: {
    userId: number;
    prepId: number | null;
    companyName: string | null;
    roleTitle: string | null;
    kind: PracticeKind;
    isVoice: boolean;
    questions: Asked[];
    now: Date;
  },
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO practice_sessions
         (user_id, prep_id, company_name, role_title, kind, is_voice, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
      [
        input.userId,
        input.prepId,
        input.companyName,
        input.roleTitle,
        input.kind,
        input.isVoice,
        input.now,
      ],
    ),
  );
  if (!row) throw new Error('No practice session was stored.');
  for (const [index, asked] of input.questions.entries()) {
    await insertQuestion(tx, row.id, { ...asked, position: index + 1, isFollowUp: false });
  }
  return row.id;
}

export async function insertQuestion(
  tx: Sql,
  sessionId: number,
  asked: Asked & { position: number; isFollowUp: boolean },
): Promise<void> {
  await tx.query(
    `INSERT INTO practice_answers
       (practice_session_id, position, is_follow_up, question, question_kind, question_key, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      sessionId,
      asked.position,
      asked.isFollowUp,
      asked.question.slice(0, 1300),
      asked.kind,
      asked.key.slice(0, 80),
      JSON.stringify(asked.notes),
    ],
  );
}

export interface Given {
  body: string;
  isSpoken: boolean;
  seconds: number | null;
}

/** False: it was answered or skipped in another tab meanwhile. */
export async function saveAnswer(
  tx: Sql,
  answerId: number,
  given: Given,
  now: Date,
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `UPDATE practice_answers
     SET status = 'answered', body = $2, is_spoken = $3, seconds = $4, answered_at = $5, updated_at = $5
     WHERE id = $1 AND status = 'waiting' AND replaced_at IS NULL`,
    [answerId, given.body, given.isSpoken, given.seconds, now],
  );
  return (rowCount ?? 0) > 0;
}

export async function markSkipped(tx: Sql, answerIds: number[]): Promise<void> {
  await tx.query(
    `UPDATE practice_answers SET status = 'skipped', updated_at = now()
     WHERE id = ANY($1::int[]) AND status = 'waiting'`,
    [answerIds],
  );
}

/** The old try stays to be compared with; the new one counts from now on. */
export async function replaceAnswer(
  tx: Sql,
  sessionId: number,
  old: PracticeAnswer,
  given: Given,
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE practice_answers SET replaced_at = $2, updated_at = $2 WHERE id = $1 AND replaced_at IS NULL`,
    [old.id, now],
  );
  await tx.query(
    `INSERT INTO practice_answers
       (practice_session_id, position, is_follow_up, question, question_kind, question_key, notes,
        status, body, is_spoken, seconds, answered_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'answered', $8, $9, $10, $11)`,
    [
      sessionId,
      old.position,
      old.isFollowUp,
      old.question,
      old.kind,
      old.key,
      JSON.stringify(old.notes),
      given.body,
      given.isSpoken,
      given.seconds,
      now,
    ],
  );
}

export async function correctAnswer(tx: Sql, answer: PracticeAnswer, body: string): Promise<void> {
  await tx.query(
    `UPDATE practice_answers SET body = $2, is_corrected = true, review = $3::jsonb, updated_at = now()
     WHERE id = $1`,
    [answer.id, body, answer.review ? JSON.stringify({ ...answer.review, isOld: true }) : null],
  );
}

/** The words of every try at this question go, and what was made of them. */
export async function clearAnswer(
  tx: Sql,
  sessionId: number,
  answer: PracticeAnswer,
): Promise<void> {
  await tx.query(
    `UPDATE practice_answers
     SET status = 'deleted', body = NULL, review = NULL, seconds = NULL, updated_at = now()
     WHERE practice_session_id = $1 AND position = $2 AND is_follow_up = $3`,
    [sessionId, answer.position, answer.isFollowUp],
  );
}

/** Which answers the AI still has to read, or has read before they were corrected. */
export async function dropOldReviews(tx: Sql, sessionId: number): Promise<void> {
  await tx.query(
    `UPDATE practice_answers SET review = NULL, updated_at = now()
     WHERE practice_session_id = $1 AND replaced_at IS NULL AND review ->> 'isOld' = 'true'`,
    [sessionId],
  );
}

export async function setReviewing(tx: Sql, sessionId: number, now: Date): Promise<void> {
  await tx.query(
    `UPDATE practice_sessions
     SET status = 'reviewing', read_count = read_count + 1,
         finished_at = coalesce(finished_at, $2), updated_at = $2
     WHERE id = $1`,
    [sessionId, now],
  );
}

/** What was made of each answer. One corrected or deleted meanwhile is left alone. */
export async function saveReviews(
  tx: Sql,
  sessionId: number,
  reviews: { answerId: number; body: string; review: Review }[],
  status: 'ready' | 'failed',
): Promise<void> {
  for (const { answerId, body, review } of reviews) {
    await tx.query(
      `UPDATE practice_answers SET review = $3::jsonb, updated_at = now()
       WHERE id = $1 AND status = 'answered' AND body = $2`,
      [answerId, body, JSON.stringify(review)],
    );
  }
  await tx.query(
    `UPDATE practice_sessions SET status = $2, updated_at = now()
     WHERE id = $1 AND status = 'reviewing'`,
    [sessionId, status],
  );
}

export async function deleteSession(tx: Sql, sessionId: number): Promise<void> {
  await tx.query('DELETE FROM practice_answers WHERE practice_session_id = $1', [sessionId]);
  await tx.query('DELETE FROM practice_sessions WHERE id = $1', [sessionId]);
}
