import { z } from 'zod';
import { first, sqlPool, type Sql } from '@/lib/db/tx';
import { askedSchema, type Debrief, type DuePromise, type Kept } from './types';

/** Every read is by the owner's id. */

interface Row {
  id: number;
  interview_id: number | null;
  pitch_id: number | null;
  company_name: string;
  role_title: string;
  held_on: string;
  met: string;
  questions: unknown;
  went_well: string;
  would_change: string;
  learned: string;
  liked: string;
}
interface PromiseRow {
  id: number;
  debrief_id: number;
  is_mine: boolean;
  what: string;
  due_on: string | null;
  done_at: Date | null;
}
const COLUMNS =
  "d.id, d.interview_id, d.pitch_id, d.company_name, d.role_title, to_char(d.held_on, 'YYYY-MM-DD') AS held_on, d.met, d.questions, d.went_well, d.would_change, d.learned, d.liked";
const PROMISE =
  "p.id, p.debrief_id, p.is_mine, p.what, to_char(p.due_on, 'YYYY-MM-DD') AS due_on, p.done_at";

const kept = (row: PromiseRow): Kept => ({
  id: row.id,
  isMine: row.is_mine,
  what: row.what,
  dueOn: row.due_on,
  isDone: row.done_at !== null,
});
function debriefOf(row: Row, promises: PromiseRow[]): Debrief {
  const questions = z.array(askedSchema).safeParse(row.questions);
  return {
    id: row.id,
    interviewId: row.interview_id,
    pitchId: row.pitch_id,
    companyName: row.company_name,
    roleTitle: row.role_title,
    heldOn: row.held_on,
    met: row.met,
    questions: questions.success ? questions.data : [],
    wentWell: row.went_well,
    wouldChange: row.would_change,
    learned: row.learned,
    liked: row.liked,
    promises: promises.filter((each) => each.debrief_id === row.id).map(kept),
  };
}
async function withPromises(rows: Row[], db: Sql): Promise<Debrief[]> {
  if (rows.length === 0) return [];
  const promises = await db.query<PromiseRow>(
    `SELECT ${PROMISE} FROM debrief_promises p WHERE p.debrief_id = ANY($1::int[])
     ORDER BY p.is_mine DESC, p.due_on NULLS LAST, p.id`,
    [rows.map(({ id }) => id)],
  );
  return rows.map((row) => debriefOf(row, promises.rows));
}

export async function loadOwn(
  userId: number,
  id: number,
  db: Sql = sqlPool(),
): Promise<Debrief | null> {
  const { rows } = await db.query<Row>(
    `SELECT ${COLUMNS} FROM debriefs d WHERE d.id = $1 AND d.user_id = $2`,
    [id, userId],
  );
  return (await withPromises(rows, db))[0] ?? null;
}

export async function listOwn(userId: number, limit: number): Promise<Debrief[]> {
  const db = sqlPool();
  const { rows } = await db.query<Row>(
    `SELECT ${COLUMNS} FROM debriefs d WHERE d.user_id = $1
     ORDER BY d.held_on DESC, d.id DESC LIMIT $2`,
    [userId, limit],
  );
  return withPromises(rows, db);
}

export async function idForInterview(userId: number, interviewId: number, db: Sql = sqlPool()) {
  const row = first(
    await db.query<{ id: number }>(
      'SELECT id FROM debriefs WHERE interview_id = $1 AND user_id = $2',
      [interviewId, userId],
    ),
  );
  return row?.id ?? null;
}

export type Written = Omit<Debrief, 'id' | 'promises'>;
const values = (it: Written) => [
  it.companyName,
  it.roleTitle,
  it.heldOn,
  it.met,
  JSON.stringify(it.questions),
  it.wentWell,
  it.wouldChange,
  it.learned,
  it.liked,
];

export async function insert(db: Sql, userId: number, it: Written): Promise<number> {
  const row = first(
    await db.query<{ id: number }>(
      `INSERT INTO debriefs (company_name, role_title, held_on, met, questions, went_well,
         would_change, learned, liked, user_id, interview_id, pitch_id)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [...values(it), userId, it.interviewId, it.pitchId],
    ),
  );
  return (row as { id: number }).id;
}
/** Say which interview it is about. Once said, it stays. */
export async function link(db: Sql, id: number, it: Written): Promise<void> {
  await db.query(
    'UPDATE debriefs SET interview_id = $2, pitch_id = $3 WHERE id = $1 AND interview_id IS NULL',
    [id, it.interviewId, it.pitchId],
  );
}

export async function update(db: Sql, id: number, it: Written, now: Date): Promise<void> {
  await db.query(
    `UPDATE debriefs SET company_name = $1, role_title = $2, held_on = $3, met = $4,
       questions = $5::jsonb, went_well = $6, would_change = $7, learned = $8, liked = $9,
       updated_at = $11 WHERE id = $10`,
    [...values(it), id, now],
  );
}

export async function savePromises(
  db: Sql,
  debriefId: number,
  promises: (Omit<Kept, 'isDone' | 'id'> & { id: number | null })[],
  now: Date,
): Promise<void> {
  const ids = promises.flatMap(({ id }) => (id ? [id] : []));
  await db.query(
    'DELETE FROM debrief_promises WHERE debrief_id = $1 AND NOT (id = ANY($2::int[]))',
    [debriefId, ids],
  );
  for (const each of promises) {
    if (each.id) {
      // A new day brings a new reminder.
      await db.query(
        `UPDATE debrief_promises SET is_mine = $3, what = $4, due_on = $5,
           emailed_at = CASE WHEN due_on IS DISTINCT FROM $5::date THEN NULL ELSE emailed_at END,
           updated_at = $6 WHERE id = $1 AND debrief_id = $2`,
        [each.id, debriefId, each.isMine, each.what, each.dueOn, now],
      );
    } else {
      await db.query(
        'INSERT INTO debrief_promises (debrief_id, is_mine, what, due_on) VALUES ($1, $2, $3, $4)',
        [debriefId, each.isMine, each.what, each.dueOn],
      );
    }
  }
}

export async function setDone(
  userId: number,
  promiseId: number,
  isDone: boolean,
  now: Date,
): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE debrief_promises p SET done_at = $3, updated_at = $4
     FROM debriefs d WHERE p.id = $1 AND d.id = p.debrief_id AND d.user_id = $2`,
    [promiseId, userId, isDone ? now : null, now],
  );
  return (rowCount ?? 0) > 0;
}

export async function remove(userId: number, id: number): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    'DELETE FROM debriefs WHERE id = $1 AND user_id = $2',
    [id, userId],
  );
  return (rowCount ?? 0) > 0;
}

export async function listDue(userId: number, today: string): Promise<DuePromise[]> {
  const { rows } = await sqlPool().query<
    PromiseRow & { pitch_id: number | null; company_name: string; role_title: string }
  >(
    `SELECT ${PROMISE}, d.pitch_id, d.company_name, d.role_title
     FROM debrief_promises p JOIN debriefs d ON d.id = p.debrief_id
     WHERE d.user_id = $1 AND p.done_at IS NULL AND p.due_on <= $2
     ORDER BY p.due_on, p.id LIMIT 20`,
    [userId, today],
  );
  return rows.map((row) => ({
    ...kept(row),
    debriefId: row.debrief_id,
    pitchId: row.pitch_id,
    companyName: row.company_name,
    roleTitle: row.role_title,
  }));
}

/** Take what is due today for each person before it is handed over: one email, however many. */
export async function claimDue(
  today: string,
  now: Date,
  limit: number,
): Promise<{ email: string; ids: number[] }[]> {
  const { rows } = await sqlPool().query<{ email: string; ids: number[] }>(
    `WITH due AS (
       SELECT p.id FROM debrief_promises p
       WHERE p.done_at IS NULL AND p.emailed_at IS NULL AND p.due_on = $1
       ORDER BY p.id LIMIT $3 FOR UPDATE SKIP LOCKED
     ), taken AS (
       UPDATE debrief_promises p SET emailed_at = $2 FROM due WHERE p.id = due.id
       RETURNING p.id, p.debrief_id
     )
     SELECT u.email, array_agg(taken.id) AS ids
     FROM taken JOIN debriefs d ON d.id = taken.debrief_id
     JOIN users u ON u.id = d.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL
     GROUP BY u.id, u.email`,
    [today, now, limit],
  );
  return rows;
}
export async function release(ids: number[]): Promise<void> {
  await sqlPool().query('UPDATE debrief_promises SET emailed_at = NULL WHERE id = ANY($1::int[])', [
    ids,
  ]);
}
