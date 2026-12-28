import { first, inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';

/** All database access for reminders. Only this file names their table. */

export interface ReminderRow {
  id: number;
  userId: number;
  pitchId: number;
  interviewId: number | null;
  remindAt: Date;
  note: string | null;
}
const COLUMNS = `id, user_id AS "userId", pitch_id AS "pitchId", interview_id AS "interviewId",
  remind_at AS "remindAt", note`;

export async function loadOpen(userId: number, pitchId: number): Promise<ReminderRow | null> {
  return first(
    await sqlPool().query<ReminderRow>(
      `SELECT ${COLUMNS} FROM reminders WHERE user_id = $1 AND pitch_id = $2 AND done_at IS NULL`,
      [userId, pitchId],
    ),
  );
}

export async function listDueOf(userId: number, now: Date): Promise<ReminderRow[]> {
  const { rows } = await sqlPool().query<ReminderRow>(
    `SELECT ${COLUMNS} FROM reminders
     WHERE user_id = $1 AND done_at IS NULL AND remind_at <= $2 ORDER BY remind_at, id`,
    [userId, now],
  );
  return rows;
}

/** A new one takes the place of the one before it. */
export async function replaceOpen(row: Omit<ReminderRow, 'id'>, now: Date): Promise<void> {
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, `reminder:${row.userId}:${row.pitchId}`);
    await tx.query(
      `UPDATE reminders SET done_at = $3, updated_at = $3
       WHERE user_id = $1 AND pitch_id = $2 AND done_at IS NULL`,
      [row.userId, row.pitchId, now],
    );
    await tx.query(
      `INSERT INTO reminders (user_id, pitch_id, interview_id, remind_at, note, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6)`,
      [row.userId, row.pitchId, row.interviewId, row.remindAt, row.note, now],
    );
  });
}

export async function finish(userId: number, pitchId: number, now: Date): Promise<void> {
  await sqlPool().query(
    `UPDATE reminders SET done_at = $3, updated_at = $3
     WHERE user_id = $1 AND pitch_id = $2 AND done_at IS NULL`,
    [userId, pitchId, now],
  );
}

export async function moveTo(id: number, remindAt: Date, now: Date): Promise<void> {
  await sqlPool().query(
    `UPDATE reminders SET remind_at = $2, updated_at = $3
     WHERE id = $1 AND done_at IS NULL AND emailed_at IS NULL`,
    [id, remindAt, now],
  );
}

/** Those the run looks at: due and not emailed, and every one that hangs on an interview. */
export async function listToLookAt(now: Date, limit: number): Promise<ReminderRow[]> {
  const { rows } = await sqlPool().query<ReminderRow>(
    `SELECT ${COLUMNS} FROM reminders
     WHERE done_at IS NULL AND emailed_at IS NULL
       AND (remind_at <= $1 OR interview_id IS NOT NULL)
     ORDER BY remind_at, id LIMIT $2`,
    [now, limit],
  );
  return rows;
}

/** Take the email of one reminder before it is handed over. Null: taken, done or moved. */
export async function claimEmail(id: number, now: Date): Promise<{ email: string } | null> {
  return first(
    await sqlPool().query<{ email: string }>(
      `UPDATE reminders r SET emailed_at = $2, updated_at = $2
       FROM users u
       WHERE r.id = $1 AND r.done_at IS NULL AND r.emailed_at IS NULL AND r.remind_at <= $2
         AND u.id = r.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL
       RETURNING u.email`,
      [id, now],
    ),
  );
}

export async function releaseEmail(id: number): Promise<void> {
  await sqlPool().query('UPDATE reminders SET emailed_at = NULL WHERE id = $1', [id]);
}
