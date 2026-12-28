import { first, inSqlTransaction, sqlPool } from '@/lib/db/tx';

/** All database access for the morning picks. Only this file names their tables. */

export interface PickSettings {
  isOn: boolean;
  turnedOnAt: Date | null;
}

export async function loadSettings(userId: number): Promise<PickSettings | null> {
  return first(
    await sqlPool().query<PickSettings>(
      `SELECT is_on AS "isOn", turned_on_at AS "turnedOnAt"
       FROM morning_pick_settings WHERE user_id = $1`,
      [userId],
    ),
  );
}

/** Turning it on again when it is on already does not move the time it was turned on. */
export async function saveSettings(
  userId: number,
  isOn: boolean,
  newToken: string,
  now: Date,
): Promise<void> {
  await sqlPool().query(
    `INSERT INTO morning_pick_settings (user_id, is_on, turned_on_at, stop_token, created_at, updated_at)
     VALUES ($1, $2, CASE WHEN $2 THEN $4::timestamptz END, $3, $4, $4)
     ON CONFLICT (user_id) DO UPDATE SET
       turned_on_at = CASE WHEN excluded.is_on AND NOT morning_pick_settings.is_on
                           THEN excluded.turned_on_at ELSE morning_pick_settings.turned_on_at END,
       is_on = excluded.is_on, updated_at = excluded.updated_at`,
    [userId, isOn, newToken, now],
  );
}

/** Whether the link goes with an email that is on now; null when it goes with nothing. */
export async function loadByStopToken(token: string): Promise<{ isOn: boolean } | null> {
  return first(
    await sqlPool().query<{ isOn: boolean }>(
      'SELECT is_on AS "isOn" FROM morning_pick_settings WHERE stop_token = $1',
      [token],
    ),
  );
}

export async function turnOffByToken(token: string, now: Date): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    'UPDATE morning_pick_settings SET is_on = false, updated_at = $2 WHERE stop_token = $1',
    [token, now],
  );
  return (rowCount ?? 0) > 0;
}

/** People who want the email, turned it on before `before`, and were not looked at on `day`. */
export async function listDue(day: string, before: Date, limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ userId: number }>(
    `SELECT s.user_id AS "userId"
     FROM morning_pick_settings s
     JOIN users u ON u.id = s.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL
     WHERE s.is_on AND s.turned_on_at < $2
       AND NOT EXISTS (SELECT 1 FROM morning_pick_days d WHERE d.user_id = s.user_id AND d.day = $1)
     ORDER BY s.user_id
     LIMIT $3`,
    [day, before, limit],
  );
  return rows.map((row) => row.userId);
}

export interface Pick {
  roleId: number;
  /** Why it was picked, as it was then. What is shown is read from the match again. */
  reason: string;
}

/** Keep one day's picks. False when another run has done this person's day. */
export async function saveDay(
  userId: number,
  day: string,
  picks: Pick[],
  now: Date,
): Promise<boolean> {
  return inSqlTransaction(async (tx) => {
    const { rowCount } = await tx.query(
      `INSERT INTO morning_pick_days (user_id, day, created_at) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, day) DO NOTHING`,
      [userId, day, now],
    );
    if (!rowCount) return false;
    for (const [index, pick] of picks.entries()) {
      await tx.query(
        `INSERT INTO morning_picks (user_id, role_id, day, position, reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, pick.roleId, day, index + 1, pick.reason, now],
      );
    }
    return true;
  });
}

export async function loadDay(userId: number, day: string): Promise<Pick[]> {
  const { rows } = await sqlPool().query<Pick>(
    `SELECT role_id AS "roleId", reason FROM morning_picks
     WHERE user_id = $1 AND day = $2 ORDER BY position`,
    [userId, day],
  );
  return rows;
}

/** What was picked on any day, by role and by name: a job posted again is the same job. */
export async function loadPickedJobs(
  userId: number,
): Promise<{ roleId: number; companyId: number; title: string }[]> {
  const { rows } = await sqlPool().query<{ roleId: number; companyId: number; title: string }>(
    `SELECT p.role_id AS "roleId", r.company_id AS "companyId", r.title
     FROM morning_picks p JOIN roles r ON r.id = p.role_id WHERE p.user_id = $1`,
    [userId],
  );
  return rows;
}

/** People whose picks of `day` have not been emailed. A day with no picks has no email. */
export async function listUnsent(day: string, limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ userId: number }>(
    `SELECT d.user_id AS "userId" FROM morning_pick_days d
     WHERE d.day = $1 AND d.emailed_at IS NULL
       AND EXISTS (SELECT 1 FROM morning_picks p WHERE p.user_id = d.user_id AND p.day = d.day)
       AND EXISTS (SELECT 1 FROM morning_pick_settings s WHERE s.user_id = d.user_id AND s.is_on)
     ORDER BY d.user_id LIMIT $2`,
    [day, limit],
  );
  return rows.map((row) => row.userId);
}

/** Take one email to send. Null when it was taken before, or the person has turned it off. */
export async function claimEmail(
  userId: number,
  day: string,
  now: Date,
): Promise<{ email: string; stopToken: string } | null> {
  return first(
    await sqlPool().query<{ email: string; stopToken: string }>(
      `UPDATE morning_pick_days d SET emailed_at = $3
       FROM morning_pick_settings s, users u
       WHERE d.user_id = $1 AND d.day = $2 AND d.emailed_at IS NULL
         AND s.user_id = d.user_id AND s.is_on
         AND u.id = d.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL
       RETURNING u.email, s.stop_token AS "stopToken"`,
      [userId, day, now],
    ),
  );
}

export async function releaseEmail(userId: number, day: string): Promise<void> {
  await sqlPool().query(
    'UPDATE morning_pick_days SET emailed_at = NULL WHERE user_id = $1 AND day = $2',
    [userId, day],
  );
}
