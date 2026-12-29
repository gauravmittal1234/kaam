import { sqlPool, type Sql } from '@/lib/db/tx';
import { isStoredDoor, type StoredDoor } from './types';

/** The pitch is known to be the caller's before any of these is asked. */

export async function loadOwn(userId: number, pitchId: number): Promise<Map<StoredDoor, string>> {
  const { rows } = await sqlPool().query<{ door: string; body: string }>(
    'SELECT door, body FROM pitch_doors WHERE pitch_id = $1 AND user_id = $2',
    [pitchId, userId],
  );
  return new Map(rows.flatMap(({ door, body }) => (isStoredDoor(door) ? [[door, body]] : [])));
}

/** Null takes their version away: the one made by rule is back. */
export async function saveOwn(
  userId: number,
  pitchId: number,
  door: StoredDoor,
  body: string | null,
  now: Date,
  db: Sql = sqlPool(),
): Promise<void> {
  if (body === null) {
    await db.query('DELETE FROM pitch_doors WHERE pitch_id = $1 AND user_id = $2 AND door = $3', [
      pitchId,
      userId,
      door,
    ]);
    return;
  }
  await db.query(
    `INSERT INTO pitch_doors (user_id, pitch_id, door, body) VALUES ($1, $2, $3, $4)
     ON CONFLICT (pitch_id, door) DO UPDATE SET body = EXCLUDED.body, updated_at = $5`,
    [userId, pitchId, door, body, now],
  );
}

export async function countRunsSince(userId: number, since: Date, db: Sql = sqlPool()) {
  const { rows } = await db.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM pitch_door_runs WHERE user_id = $1 AND created_at > $2',
    [userId, since],
  );
  return rows[0]?.count ?? 0;
}
export async function insertRun(userId: number, now: Date, db: Sql): Promise<void> {
  await db.query('INSERT INTO pitch_door_runs (user_id, created_at) VALUES ($1, $2)', [
    userId,
    now,
  ]);
}
