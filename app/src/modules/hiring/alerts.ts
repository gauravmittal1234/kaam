import { getConfig } from '@/lib/config';
import { inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';
import { companyIsReviewedSql } from '@/modules/companies';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';

/**
 * Emails to a hiring team that applicants or messages are waiting. An email holds counts and
 * a link, nothing else: no names, no roles, nothing a candidate wrote.
 *
 * Each person hears at most once in three hours, and only about what came since the last
 * email. Anyone can switch theirs off on their Account page. Nobody is told about a company that is on hold or not reviewed: they could not look.
 */

export const HIRING_ALERTS_JOB = 'hiring.alerts';
export const HIRING_ALERTS_EVERY_MS = 5 * 60_000;

/** The least time between two emails to one person. */
const QUIET_HOURS = 3;
/** What waited longer than this before the first email is old news. */
const LOOK_BACK_DAYS = 2;
const BATCH = 200;

interface Waiting {
  userId: number;
  email: string;
  applicants: number;
  messages: number;
}

/** Marks people as told in the same step that finds them, so two runs never tell one person twice. */
async function claimWaiting(now: Date): Promise<Waiting[]> {
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, 'hiring:alerts');
    const { rows } = await tx.query<Waiting>(
      `WITH people AS (
         SELECT u.id, u.email, u.company_id,
                greatest(a.notified_at, $1::timestamptz - make_interval(days => $2)) AS since
         FROM users u
         JOIN companies c ON c.id = u.company_id
         LEFT JOIN hiring_alerts a ON a.user_id = u.id
         WHERE u.kind = 'hiring' AND u.is_work_email_verified AND u.deleted_at IS NULL
           AND ${companyIsReviewedSql('c')} AND NOT coalesce(a.is_off, false)
           AND (a.notified_at IS NULL OR a.notified_at <= $1::timestamptz - make_interval(hours => $3))
       ), counted AS (
         SELECT p.id AS "userId", p.email,
           (SELECT count(*)::int FROM applications ap
             WHERE ap.company_id = p.company_id AND ap.stage = 'new'
               AND ap.created_at > p.since AND ap.created_at <= $1) AS applicants,
           (SELECT count(*)::int FROM application_messages m
             JOIN applications ap ON ap.id = m.application_id
             WHERE ap.company_id = p.company_id AND m.sender_side = 'candidate'
               AND m.seen_at IS NULL AND m.created_at > p.since AND m.created_at <= $1) AS messages
         FROM people p
       )
       SELECT * FROM counted WHERE applicants + messages > 0 ORDER BY "userId" LIMIT $4`,
      [now, LOOK_BACK_DAYS, QUIET_HOURS, BATCH],
    );
    if (rows.length > 0) {
      await tx.query(
        `INSERT INTO hiring_alerts (user_id, notified_at)
         SELECT unnest($1::int[]), $2
         ON CONFLICT (user_id) DO UPDATE SET notified_at = $2, updated_at = now()`,
        [rows.map((row) => row.userId), now],
      );
    }
    return rows;
  });
}

/** Their own choice, whatever their colleagues chose. */
export async function areAlertsOn(userId: number): Promise<boolean> {
  const { rows } = await sqlPool().query<{ isOff: boolean }>(
    'SELECT is_off AS "isOff" FROM hiring_alerts WHERE user_id = $1',
    [userId],
  );
  return !rows[0]?.isOff;
}

export async function setAlertsOn(userId: number, isOn: boolean): Promise<void> {
  await sqlPool().query(
    `INSERT INTO hiring_alerts (user_id, is_off) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET is_off = $2, updated_at = now()`,
    [userId, !isOn],
  );
}

const some = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** Run by the worker. A failed email is logged and not repeated: the screens show the same counts. */
export async function runHiringAlerts(options: { now?: Date } = {}): Promise<{ sent: number }> {
  const waiting = await claimWaiting(options.now ?? new Date());
  const { appName, appUrl } = getConfig();
  let sent = 0;
  for (const { email, applicants, messages } of waiting) {
    const what = [
      applicants ? some(applicants, 'new applicant') : '',
      messages ? some(messages, 'new message') : '',
    ]
      .filter(Boolean)
      .join(' and ');
    try {
      await getPorts().notify.send({
        channel: 'email',
        to: email,
        subject: `${appName}: ${what}`,
        body: `${what} waiting for your company on ${appName}.\n\n${appUrl}/hiring\n\nYou get this at most once in ${QUIET_HOURS} hours, and only when something new came in. To switch it off: ${appUrl}/hiring/account#emails`,
      });
      sent += 1;
    } catch (error) {
      getLogger().warn('hiring.alert_failed', { err: error });
    }
  }
  return { sent };
}
