import { companyIsReviewedSql } from '@/modules/companies';
import { first, inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';

/** All database access for kept searches, followed companies and their email. */

export const EMAIL_EVERY = ['off', 'daily', 'weekly'] as const;
export type EmailEvery = (typeof EMAIL_EVERY)[number];
/** More than anybody can look through. */
export const MOST_SEARCHES = 20;
export const MOST_FOLLOWS = 200;

export interface StoredSearch {
  id: number;
  userId: number;
  name: string;
  query: string;
  email: EmailEvery;
  isPaused: boolean;
  lastLookedAt: Date;
  mailedThrough: Date;
}

const COLUMNS = `id, user_id AS "userId", name, query, email, is_paused AS "isPaused",
  last_looked_at AS "lastLookedAt", mailed_through AS "mailedThrough"`;

export async function loadSearches(userId: number): Promise<StoredSearch[]> {
  const { rows } = await sqlPool().query<StoredSearch>(
    `SELECT ${COLUMNS} FROM job_searches WHERE user_id = $1 ORDER BY is_paused, id`,
    [userId],
  );
  return rows;
}

/** Null when they keep as many as they may. The same search is kept once, under its newest name. */
export async function insertSearch(
  search: { userId: number; name: string; query: string; email: EmailEvery },
  now: Date,
): Promise<number | null> {
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `job-search:${search.userId}`);
    const same = first(
      await tx.query<{ id: number }>(
        `UPDATE job_searches SET name = $3, email = $4, is_paused = false, updated_at = $5,
                mailed_through = CASE WHEN email = 'off' OR is_paused THEN $5 ELSE mailed_through END
         WHERE user_id = $1 AND query = $2 RETURNING id`,
        [search.userId, search.query, search.name, search.email, now],
      ),
    );
    if (same) return same.id;
    const made = first(
      await tx.query<{ id: number }>(
        `INSERT INTO job_searches
           (user_id, name, query, email, last_looked_at, mailed_through, created_at, updated_at)
         SELECT $1, $2, $3, $4, $5, $5, $5, $5
         WHERE (SELECT count(*) FROM job_searches WHERE user_id = $1) < ${MOST_SEARCHES}
         RETURNING id`,
        [search.userId, search.name, search.query, search.email, now],
      ),
    );
    return made?.id ?? null;
  });
}

/** An email turned on, or a search taken up again, starts from now: nothing old is sent. */
export async function updateSearch(
  userId: number,
  id: number,
  change: { name?: string; query?: string; email?: EmailEvery; isPaused?: boolean },
  now: Date,
): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE job_searches SET
       mailed_through = CASE
         WHEN ($5::varchar IS NOT NULL AND email = 'off') OR ($6::boolean IS FALSE AND is_paused)
           OR $4::varchar IS NOT NULL THEN $7 ELSE mailed_through END,
       last_looked_at = CASE WHEN $4::varchar IS NOT NULL THEN $7 ELSE last_looked_at END,
       name = coalesce($3, name), query = coalesce($4, query), email = coalesce($5, email),
       is_paused = coalesce($6, is_paused), updated_at = $7
     WHERE user_id = $1 AND id = $2`,
    [
      userId,
      id,
      change.name ?? null,
      change.query ?? null,
      change.email ?? null,
      change.isPaused ?? null,
      now,
    ],
  );
  return (rowCount ?? 0) > 0;
}

export async function deleteSearch(userId: number, id: number): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    'DELETE FROM job_searches WHERE user_id = $1 AND id = $2',
    [userId, id],
  );
  return (rowCount ?? 0) > 0;
}

export async function markLooked(userId: number, id: number, now: Date): Promise<void> {
  await sqlPool().query(
    'UPDATE job_searches SET last_looked_at = $3, updated_at = $3 WHERE user_id = $1 AND id = $2',
    [userId, id, now],
  );
}

// --- companies they follow ----------------------------------------------------------------

export interface Follow {
  companyId: number;
  seenAt: Date;
}

export async function loadFollows(userId: number): Promise<Follow[]> {
  const { rows } = await sqlPool().query<Follow>(
    `SELECT company_id AS "companyId", seen_at AS "seenAt" FROM company_follows
     WHERE user_id = $1 ORDER BY created_at DESC, company_id`,
    [userId],
  );
  return rows;
}

/** False when they follow as many as they may, or there is no such company to follow. */
export async function insertFollow(userId: number, companyId: number, now: Date): Promise<boolean> {
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `job-search:${userId}`);
    await tx.query(
      `INSERT INTO company_follows (user_id, company_id, seen_at, created_at, updated_at)
       SELECT $1, c.id, $3, $3, $3 FROM companies c
       WHERE c.id = $2 AND c.deleted_at IS NULL AND NOT c.is_private
         AND ${companyIsReviewedSql('c')}
         AND (SELECT count(*) FROM company_follows WHERE user_id = $1) < ${MOST_FOLLOWS}
       ON CONFLICT (user_id, company_id) DO NOTHING`,
      [userId, companyId, now],
    );
    const { rows } = await tx.query(
      'SELECT 1 FROM company_follows WHERE user_id = $1 AND company_id = $2',
      [userId, companyId],
    );
    return rows.length > 0;
  });
}

export async function deleteFollow(userId: number, companyId: number): Promise<void> {
  await sqlPool().query('DELETE FROM company_follows WHERE user_id = $1 AND company_id = $2', [
    userId,
    companyId,
  ]);
}

/** Without `companyId`: all of them. */
export async function markFollowsSeen(
  userId: number,
  companyId: number | null,
  now: Date,
): Promise<void> {
  await sqlPool().query(
    `UPDATE company_follows SET seen_at = $3, updated_at = $3
     WHERE user_id = $1 AND ($2::int IS NULL OR company_id = $2)`,
    [userId, companyId, now],
  );
}

// --- the email ------------------------------------------------------------------------------

export interface MailSettings {
  followEmail: EmailEvery;
  followMailedThrough: Date;
}

export async function loadMailSettings(userId: number): Promise<MailSettings | null> {
  return first(
    await sqlPool().query<MailSettings>(
      `SELECT follow_email AS "followEmail", follow_mailed_through AS "followMailedThrough"
       FROM job_mail_settings WHERE user_id = $1`,
      [userId],
    ),
  );
}

/** Makes the row that holds the stop link. Without `followEmail` nothing else about it changes. */
export async function saveMailSettings(
  userId: number,
  newToken: string,
  now: Date,
  followEmail: EmailEvery | null = null,
): Promise<void> {
  await sqlPool().query(
    `INSERT INTO job_mail_settings
       (user_id, follow_email, follow_mailed_through, stop_token, created_at, updated_at)
     VALUES ($1, coalesce($4, 'off'), $3, $2, $3, $3)
     ON CONFLICT (user_id) DO UPDATE SET
       follow_mailed_through = CASE WHEN $4::varchar IS NOT NULL AND job_mail_settings.follow_email = 'off'
                                    THEN $3 ELSE job_mail_settings.follow_mailed_through END,
       follow_email = coalesce($4, job_mail_settings.follow_email), updated_at = $3`,
    [userId, newToken, now, followEmail],
  );
}

/** Whether any of these emails is on for whoever the link belongs to. Null: it is nobody's. */
export async function loadByStopToken(token: string): Promise<{ isOn: boolean } | null> {
  return first(
    await sqlPool().query<{ isOn: boolean }>(
      `SELECT s.follow_email <> 'off' OR EXISTS (
         SELECT 1 FROM job_searches j WHERE j.user_id = s.user_id AND j.email <> 'off') AS "isOn"
       FROM job_mail_settings s WHERE s.stop_token = $1`,
      [token],
    ),
  );
}

export async function turnOffByToken(token: string, now: Date): Promise<boolean> {
  return inSqlTransaction(async (tx) => {
    const owner = first(
      await tx.query<{ userId: number }>(
        `UPDATE job_mail_settings SET follow_email = 'off', updated_at = $2
         WHERE stop_token = $1 RETURNING user_id AS "userId"`,
        [token, now],
      ),
    );
    if (!owner) return false;
    await tx.query(
      `UPDATE job_searches SET email = 'off', updated_at = $2 WHERE user_id = $1 AND email <> 'off'`,
      [owner.userId, now],
    );
    return true;
  });
}

/** People with a daily email not looked at since `day`, or a weekly one since `week`. */
export async function listMailDue(day: Date, week: Date, limit: number): Promise<number[]> {
  const isDue = (every: string, through: string) =>
    `((${every} = 'daily' AND ${through} < $1) OR (${every} = 'weekly' AND ${through} < $2))`;
  const { rows } = await sqlPool().query<{ userId: number }>(
    `SELECT u.id AS "userId" FROM users u
     WHERE u.deleted_at IS NULL AND (
       EXISTS (SELECT 1 FROM job_searches j
               WHERE j.user_id = u.id AND NOT j.is_paused AND ${isDue('j.email', 'j.mailed_through')})
       OR EXISTS (SELECT 1 FROM job_mail_settings s
                  WHERE s.user_id = u.id AND ${isDue('s.follow_email', 's.follow_mailed_through')}))
     ORDER BY u.id LIMIT $3`,
    [day, week, limit],
  );
  return rows.map((row) => row.userId);
}

/** Take the one email of the day. Null: it was taken before, or the account is gone. */
export async function claimMailDay(
  userId: number,
  day: string,
  now: Date,
): Promise<{ email: string; stopToken: string } | null> {
  return first(
    await sqlPool().query<{ email: string; stopToken: string }>(
      `WITH taken AS (
         INSERT INTO job_mail_days (user_id, day, created_at) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING RETURNING user_id)
       SELECT u.email, s.stop_token AS "stopToken"
       FROM taken t JOIN users u ON u.id = t.user_id AND u.deleted_at IS NULL
       JOIN job_mail_settings s ON s.user_id = t.user_id`,
      [userId, day, now],
    ),
  );
}

export async function releaseMailDay(userId: number, day: string): Promise<void> {
  await sqlPool().query('DELETE FROM job_mail_days WHERE user_id = $1 AND day = $2', [userId, day]);
}

/** What was looked through up to `through` is done, whether or not there was anything new. */
export async function markMailed(
  userId: number,
  { searchIds, withFollows }: { searchIds: number[]; withFollows: boolean },
  through: Date,
): Promise<void> {
  await inSqlTransaction(async (tx) => {
    await tx.query(
      `UPDATE job_searches SET mailed_through = $3, updated_at = $3
       WHERE user_id = $1 AND id = ANY($2::int[])`,
      [userId, searchIds, through],
    );
    if (withFollows) {
      await tx.query(
        `UPDATE job_mail_settings SET follow_mailed_through = $2, updated_at = $2 WHERE user_id = $1`,
        [userId, through],
      );
    }
  });
}
