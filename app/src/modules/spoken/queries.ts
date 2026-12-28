import { first, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import type { QuestionId } from './questions';
import type { Failure } from './types';

/** All SQL of the spoken profile. Every statement a person can cause names the person. */

export type Status = 'writing' | 'ready' | 'failed' | 'done' | 'dropped';
export interface SetRow {
  id: number;
  userId: number;
  status: Status;
  failure: Failure | null;
  draft: unknown;
  tryCount: number;
  createdAt: Date;
}
export interface AnswerRow {
  id: number;
  question: QuestionId;
  storageKey: string | null;
  contentType: string | null;
  seconds: number | null;
  body: string | null;
  isSpoken: boolean;
}

const SET = `id, user_id AS "userId", status, failure, draft, try_count AS "tryCount",
  created_at AS "createdAt"`;
const OPEN = `status IN ('writing', 'ready', 'failed')`;

export const lockPerson = (tx: Sql, userId: number) => lockKey(tx, `spoken:${userId}`);

export async function loadOpenSet(userId: number, tx: Sql = sqlPool()): Promise<SetRow | null> {
  return first(
    await tx.query<SetRow>(`SELECT ${SET} FROM spoken_sets WHERE user_id = $1 AND ${OPEN}`, [
      userId,
    ]),
  );
}

export async function loadSet(id: number): Promise<SetRow | null> {
  return first(await sqlPool().query<SetRow>(`SELECT ${SET} FROM spoken_sets WHERE id = $1`, [id]));
}

export async function findByClientKey(
  tx: Sql,
  userId: number,
  clientKey: string,
): Promise<number | null> {
  const row = first(
    await tx.query<{ id: number }>(
      'SELECT id FROM spoken_sets WHERE user_id = $1 AND client_key = $2',
      [userId, clientKey],
    ),
  );
  return row?.id ?? null;
}

export async function countSetsSince(
  userId: number,
  since: Date,
  tx: Sql = sqlPool(),
): Promise<number> {
  const { rows } = await tx.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM spoken_sets WHERE user_id = $1 AND created_at > $2',
    [userId, since],
  );
  return rows[0]?.n ?? 0;
}

export async function insertSet(
  tx: Sql,
  set: { userId: number; clientKey: string; now: Date },
): Promise<number> {
  const { rows } = await tx.query<{ id: number }>(
    `INSERT INTO spoken_sets (user_id, client_key, created_at, updated_at)
     VALUES ($1, $2, $3, $3) RETURNING id`,
    [set.userId, set.clientKey, set.now],
  );
  return (rows[0] as { id: number }).id;
}

export async function insertAnswer(
  tx: Sql,
  setId: number,
  answer: Omit<AnswerRow, 'id'> & { now: Date },
): Promise<void> {
  await tx.query(
    `INSERT INTO spoken_answers
       (spoken_set_id, question, storage_key, content_type, seconds, body, is_spoken, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
    [
      setId,
      answer.question,
      answer.storageKey,
      answer.contentType,
      answer.seconds,
      answer.body,
      answer.isSpoken,
      answer.now,
    ],
  );
}

export async function listAnswers(setId: number, tx: Sql = sqlPool()): Promise<AnswerRow[]> {
  const { rows } = await tx.query<AnswerRow>(
    `SELECT id, question, storage_key AS "storageKey", content_type AS "contentType", seconds, body,
       is_spoken AS "isSpoken"
     FROM spoken_answers WHERE spoken_set_id = $1
     ORDER BY array_position(ARRAY['now', 'better', 'before', 'tools', 'next'], question::text)`,
    [setId],
  );
  return rows;
}

/** Keep what was heard, all or none. False: the set was dropped meanwhile, so nothing is kept. */
export async function saveHeard(
  tx: Sql,
  setId: number,
  heard: { id: number; text: string }[],
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `SELECT 1 FROM spoken_sets WHERE id = $1 AND status = 'writing' FOR UPDATE`,
    [setId],
  );
  if (rowCount !== 1) return false;
  for (const { id, text } of heard) {
    await tx.query(
      'UPDATE spoken_answers SET body = $3, updated_at = now() WHERE id = $1 AND spoken_set_id = $2',
      [id, setId, text],
    );
  }
  return true;
}

/** Only from `writing`: a set that was dropped, or finished by another run, stays as it is. */
export async function finishWriting(
  setId: number,
  outcome: { status: 'ready'; draft: unknown } | { status: 'failed'; failure: Failure },
): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE spoken_sets SET status = $2, draft = $3::jsonb, failure = $4, updated_at = now()
     WHERE id = $1 AND status = 'writing'`,
    [
      setId,
      outcome.status,
      outcome.status === 'ready' ? JSON.stringify(outcome.draft) : null,
      outcome.status === 'failed' ? outcome.failure : null,
    ],
  );
  return rowCount === 1;
}

export async function startAgain(tx: Sql, setId: number): Promise<void> {
  await tx.query(
    `UPDATE spoken_sets SET status = 'writing', failure = NULL, try_count = try_count + 1,
       updated_at = now() WHERE id = $1 AND status = 'failed'`,
    [setId],
  );
}

/** Take the words out at once, and close the set. Its files are still named, to be deleted next. */
export async function closeSet(
  tx: Sql,
  setId: number,
  status: 'done' | 'dropped',
): Promise<string[]> {
  await tx.query(
    `UPDATE spoken_sets SET status = $2, draft = NULL, failure = NULL, updated_at = now()
     WHERE id = $1`,
    [setId, status],
  );
  await tx.query('DELETE FROM spoken_answers WHERE spoken_set_id = $1 AND storage_key IS NULL', [
    setId,
  ]);
  const { rows } = await tx.query<{ key: string }>(
    `UPDATE spoken_answers SET body = NULL, updated_at = now() WHERE spoken_set_id = $1
     RETURNING storage_key AS key`,
    [setId],
  );
  return rows.map((row) => row.key);
}

/** The file is gone. An answer of a closed set has nothing left to be kept for. */
export async function forgetSound(key: string): Promise<void> {
  await sqlPool().query(
    `DELETE FROM spoken_answers a USING spoken_sets s
     WHERE a.storage_key = $1 AND s.id = a.spoken_set_id AND s.status IN ('done', 'dropped')`,
    [key],
  );
  await sqlPool().query(
    'UPDATE spoken_answers SET storage_key = NULL, updated_at = now() WHERE storage_key = $1',
    [key],
  );
}

export async function listSoundBefore(
  before: Date,
): Promise<{ id: number; setId: number; key: string; arrivedAt: Date }[]> {
  const { rows } = await sqlPool().query<{
    id: number;
    setId: number;
    key: string;
    arrivedAt: Date;
  }>(
    `SELECT id, spoken_set_id AS "setId", storage_key AS key, created_at AS "arrivedAt"
     FROM spoken_answers WHERE storage_key IS NOT NULL AND created_at <= $1 ORDER BY id`,
    [before],
  );
  return rows;
}

/** Files of closed sets, or of answers already written down, that would not go at first. */
export async function listSoundToDrop(): Promise<string[]> {
  const { rows } = await sqlPool().query<{ key: string }>(
    `SELECT a.storage_key AS key FROM spoken_answers a JOIN spoken_sets s ON s.id = a.spoken_set_id
     WHERE a.storage_key IS NOT NULL AND (a.body IS NOT NULL OR s.status IN ('done', 'dropped'))`,
  );
  return rows.map((row) => row.key);
}

export async function knownSound(keys: string[]): Promise<Set<string>> {
  const { rows } = await sqlPool().query<{ key: string }>(
    'SELECT storage_key AS key FROM spoken_answers WHERE storage_key = ANY($1::text[])',
    [keys],
  );
  return new Set(rows.map((row) => row.key));
}

export async function listOpenBefore(before: Date): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM spoken_sets WHERE ${OPEN} AND created_at <= $1 ORDER BY id`,
    [before],
  );
  return rows.map((row) => row.id);
}

export async function listStuck(before: Date): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM spoken_sets WHERE status = 'writing' AND updated_at <= $1 ORDER BY id`,
    [before],
  );
  return rows.map((row) => row.id);
}

export async function purgeRows(before: Date): Promise<void> {
  await sqlPool().query(
    `DELETE FROM spoken_sets s WHERE status IN ('done', 'dropped') AND created_at <= $1
       AND NOT EXISTS (SELECT 1 FROM spoken_answers a WHERE a.spoken_set_id = s.id)`,
    [before],
  );
}
