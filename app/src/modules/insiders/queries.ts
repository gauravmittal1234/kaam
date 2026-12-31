import { first, sqlPool, type Sql } from '@/lib/db/tx';
import { companyIsReviewedSql } from '@/modules/companies';
import type {
  Language,
  ReferralAnswer,
  ReportCategory,
  SessionMinutes,
  SessionStatus,
  Topic,
  WaitReason,
  Prices,
} from './constants';
import type { AvailabilityChange, Busy, WeeklyHours } from './schedule';

/** All database access for insider sessions. Values are always parameters. */

// --- people and companies ----------------------------------------------------

export interface PersonRow {
  id: number;
  kind: string;
  email: string;
  displayName: string | null;
}

export async function loadPerson(userId: number, tx: Sql = sqlPool()): Promise<PersonRow | null> {
  return first(
    await tx.query<PersonRow>(
      `SELECT id, kind, email, display_name AS "displayName" FROM users
       WHERE id = $1 AND deleted_at IS NULL`,
      [userId],
    ),
  );
}

export interface CompanyRow {
  id: number;
  name: string;
  domains: string[];
}

// A website its team typed counts once Rolish has looked, as in `findCompanyByDomains`.
const COMPANY_COLUMNS = `c.id, c.name,
  array_remove(ARRAY[c.email_domain,
    CASE WHEN c.created_by_user_id IS NULL OR ${companyIsReviewedSql('c')} THEN c.website_domain END
  ]::text[], NULL) AS domains`;

export async function loadCompanyRow(id: number): Promise<CompanyRow | null> {
  return first(
    await sqlPool().query<CompanyRow>(
      `SELECT ${COMPANY_COLUMNS} FROM companies c WHERE c.id = $1 AND c.deleted_at IS NULL`,
      [id],
    ),
  );
}

// --- profiles ------------------------------------------------------------------

export interface ProfileRow {
  id: number;
  userId: number;
  companyId: number | null;
  companyName: string | null;
  /** False while Rolish has the company on hold. */
  isCompanyReviewed: boolean;
  firstName: string;
  roleTitle: string;
  about: string;
  topics: Topic[];
  languages: Language[];
  sessionMinutes: SessionMinutes[];
  /** One for each length, in the same order. */
  pricesPaise: number[];
  workEmailCheckedAt: Date | null;
  termsVersion: string;
  isPaused: boolean;
  suspendedAt: Date | null;
  deletedAt: Date | null;
}

const PROFILE_COLUMNS = `p.id, p.user_id AS "userId", p.company_id AS "companyId",
  c.name AS "companyName", ${companyIsReviewedSql('c')} AS "isCompanyReviewed", p.first_name AS "firstName", p.role_title AS "roleTitle", p.about,
  p.topics, p.languages, p.session_minutes AS "sessionMinutes",
  p.prices_paise AS "pricesPaise",
  p.work_email_checked_at AS "workEmailCheckedAt", p.terms_version AS "termsVersion",
  p.is_paused AS "isPaused", p.suspended_at AS "suspendedAt", p.deleted_at AS "deletedAt"`;
const PROFILE_FROM = 'FROM insider_profiles p LEFT JOIN companies c ON c.id = p.company_id';

export const pricesOf = (row: Pick<ProfileRow, 'sessionMinutes' | 'pricesPaise'>): Prices =>
  Object.fromEntries(row.sessionMinutes.map((minutes, index) => [minutes, row.pricesPaise[index]]));

/** One person's profile, including one they have stopped: the caller checks `deletedAt`. */
export async function loadProfileOf(
  userId: number,
  tx: Sql = sqlPool(),
): Promise<ProfileRow | null> {
  return first(
    await tx.query<ProfileRow>(`SELECT ${PROFILE_COLUMNS} ${PROFILE_FROM} WHERE p.user_id = $1`, [
      userId,
    ]),
  );
}

export async function loadProfile(id: number, tx: Sql = sqlPool()): Promise<ProfileRow | null> {
  return first(
    await tx.query<ProfileRow>(`SELECT ${PROFILE_COLUMNS} ${PROFILE_FROM} WHERE p.id = $1`, [id]),
  );
}

/**
 * Open to bookings: checked since `checkedSince`, not paused, suspended or stopped, and at a
 * company (`c`) that is reviewed and not on hold.
 */
const LISTED = `${companyIsReviewedSql('c')} AND p.deleted_at IS NULL AND p.suspended_at IS NULL AND NOT p.is_paused
  AND p.work_email_checked_at > $1
  AND EXISTS (SELECT 1 FROM users u
              WHERE u.id = p.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL)`;

export async function loadListedProfile(
  id: number,
  checkedSince: Date,
): Promise<ProfileRow | null> {
  return first(
    await sqlPool().query<ProfileRow>(
      `SELECT ${PROFILE_COLUMNS} ${PROFILE_FROM} WHERE ${LISTED} AND p.id = $2`,
      [checkedSince, id],
    ),
  );
}

/**
 * Is this insider still one? The row stays as it is until the transaction ends, so someone
 * who stops or is suspended meanwhile waits, and then finds the booking made here to cancel.
 * The same goes for a hold on their company. With `checkedSince`, they must also be open to
 * new bookings.
 */
export async function lockActiveProfile(
  tx: Sql,
  id: number,
  checkedSince: Date | null = null,
): Promise<boolean> {
  const { rows } = await tx.query(
    `SELECT 1 FROM insider_profiles p JOIN companies c ON c.id = p.company_id
     WHERE p.id = $1 AND p.deleted_at IS NULL AND p.suspended_at IS NULL
       AND ${companyIsReviewedSql('c')}
       AND ($2::timestamptz IS NULL OR (NOT p.is_paused AND p.work_email_checked_at > $2))
     FOR SHARE`,
    [id, checkedSince],
  );
  return rows.length > 0;
}

export async function loadListedCompanies(
  checkedSince: Date,
  exceptUserId: number,
): Promise<CompanyRow[]> {
  const { rows } = await sqlPool().query<CompanyRow>(
    `SELECT ${COMPANY_COLUMNS} FROM companies c
     WHERE c.deleted_at IS NULL AND EXISTS (
       SELECT 1 FROM insider_profiles p WHERE p.company_id = c.id AND p.user_id <> $2 AND ${LISTED})
     ORDER BY c.name, c.id LIMIT 2000`,
    [checkedSince, exceptUserId],
  );
  return rows;
}

export async function loadListedProfiles(filter: {
  checkedSince: Date;
  exceptUserId: number;
  companyIds: number[];
  topic: string | null;
  language: string | null;
  minutes: number | null;
  limit: number;
}): Promise<ProfileRow[]> {
  const { rows } = await sqlPool().query<ProfileRow>(
    `SELECT ${PROFILE_COLUMNS} ${PROFILE_FROM}
     WHERE ${LISTED} AND p.user_id <> $2 AND p.company_id = ANY($3::int[])
       AND ($4::varchar IS NULL OR $4 = ANY(p.topics))
       AND ($5::varchar IS NULL OR $5 = ANY(p.languages))
       AND ($6::smallint IS NULL OR $6 = ANY(p.session_minutes))
     ORDER BY p.id LIMIT $7`,
    [
      filter.checkedSince,
      filter.exceptUserId,
      filter.companyIds,
      filter.topic,
      filter.language,
      filter.minutes,
      filter.limit,
    ],
  );
  return rows;
}

export async function saveProfileRow(
  tx: Sql,
  values: Pick<
    ProfileRow,
    | 'userId'
    | 'firstName'
    | 'roleTitle'
    | 'about'
    | 'topics'
    | 'languages'
    | 'sessionMinutes'
    | 'pricesPaise'
    | 'termsVersion'
  >,
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO insider_profiles (user_id, first_name, role_title, about, topics, languages,
       session_minutes, prices_paise, terms_version, terms_accepted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (user_id) DO UPDATE SET
       first_name = EXCLUDED.first_name, role_title = EXCLUDED.role_title, about = EXCLUDED.about,
       topics = EXCLUDED.topics, languages = EXCLUDED.languages,
       session_minutes = EXCLUDED.session_minutes, prices_paise = EXCLUDED.prices_paise,
       terms_accepted_at = CASE
         WHEN insider_profiles.terms_version = EXCLUDED.terms_version
              AND insider_profiles.deleted_at IS NULL
         THEN insider_profiles.terms_accepted_at ELSE EXCLUDED.terms_accepted_at END,
       terms_version = EXCLUDED.terms_version, deleted_at = NULL, updated_at = now()`,
    [
      values.userId,
      values.firstName,
      values.roleTitle,
      values.about,
      values.topics,
      values.languages,
      values.sessionMinutes,
      values.pricesPaise,
      values.termsVersion,
      now,
    ],
  );
}

export async function isWorkHashTaken(tx: Sql, hash: string, exceptUserId: number) {
  const { rows } = await tx.query(
    'SELECT 1 FROM insider_profiles WHERE work_email_hash = $1 AND user_id <> $2 LIMIT 1',
    [hash, exceptUserId],
  );
  return rows.length > 0;
}

export async function setWorkCheck(
  tx: Sql,
  userId: number,
  check: { companyId: number; hash: string; at: Date },
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `UPDATE insider_profiles SET company_id = $2, work_email_hash = $3, work_email_checked_at = $4,
       work_email_notice_sent_at = NULL, updated_at = now()
     WHERE user_id = $1 AND deleted_at IS NULL AND suspended_at IS NULL`,
    [userId, check.companyId, check.hash, check.at],
  );
  return rowCount === 1;
}

export async function setPausedRow(userId: number, isPaused: boolean): Promise<boolean> {
  const { rowCount } = await sqlPool().query(
    `UPDATE insider_profiles SET is_paused = $2, updated_at = now()
     WHERE user_id = $1 AND deleted_at IS NULL`,
    [userId, isPaused],
  );
  return rowCount === 1;
}

/**
 * Stop. The company stays, so its other people still cannot be shown to this person. A
 * suspended profile keeps its hashed address too, so the same mailbox cannot start again.
 */
export async function stopProfile(tx: Sql, userId: number, now: Date): Promise<number | null> {
  const row = first(
    await tx.query<{ id: number }>(
      `UPDATE insider_profiles SET deleted_at = $2, is_paused = false, updated_at = now(),
         work_email_hash = CASE WHEN suspended_at IS NOT NULL THEN work_email_hash END,
         work_email_checked_at = CASE WHEN suspended_at IS NOT NULL THEN work_email_checked_at END
       WHERE user_id = $1 AND deleted_at IS NULL RETURNING id`,
      [userId, now],
    ),
  );
  return row?.id ?? null;
}

export async function setSuspension(
  tx: Sql,
  id: number,
  suspension: { at: Date; by: string; reason: string } | null,
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `UPDATE insider_profiles SET suspended_at = $2, suspended_by = $3, suspension_reason = $4,
       updated_at = now() WHERE id = $1`,
    [id, suspension?.at ?? null, suspension?.by ?? null, suspension?.reason ?? null],
  );
  return rowCount === 1;
}

/** Take the profiles to tell that their check ends soon. Taken first, so none is told twice. */
export async function claimCheckNotices(
  checked: { after: Date; before: Date },
  now: Date,
): Promise<{ userId: number; checkedAt: Date }[]> {
  const { rows } = await sqlPool().query<{ userId: number; checkedAt: Date }>(
    `UPDATE insider_profiles SET work_email_notice_sent_at = $3, updated_at = now()
     WHERE deleted_at IS NULL AND suspended_at IS NULL AND work_email_notice_sent_at IS NULL
       AND work_email_checked_at > $1 AND work_email_checked_at <= $2
     RETURNING user_id AS "userId", work_email_checked_at AS "checkedAt"`,
    [checked.after, checked.before, now],
  );
  return rows;
}

export async function loadCheckedHashes(): Promise<{ companyId: number; hash: string }[]> {
  const { rows } = await sqlPool().query<{ companyId: number; hash: string }>(
    `SELECT company_id AS "companyId", work_email_hash AS hash FROM insider_profiles
     WHERE work_email_hash IS NOT NULL AND deleted_at IS NULL ORDER BY id LIMIT 10000`,
  );
  return rows;
}

export async function endChecks(hashes: string[]): Promise<void> {
  await sqlPool().query(
    `UPDATE insider_profiles SET work_email_hash = NULL, work_email_checked_at = NULL,
       updated_at = now() WHERE work_email_hash = ANY($1::text[])`,
    [hashes],
  );
}

// --- hours -----------------------------------------------------------------------

export interface HoursRow {
  weekly: WeeklyHours[];
  changes: AvailabilityChange[];
}

export async function loadHours(
  profileIds: number[],
  today: string,
  tx: Sql = sqlPool(),
): Promise<Map<number, HoursRow>> {
  const hours = new Map<number, HoursRow>(
    profileIds.map((id) => [id, { weekly: [], changes: [] }]),
  );
  const weekly = await tx.query<WeeklyHours & { profileId: number }>(
    `SELECT insider_profile_id AS "profileId", weekday, start_minute AS "startMinute",
            end_minute AS "endMinute"
     FROM insider_availability WHERE insider_profile_id = ANY($1::int[])
     ORDER BY weekday, start_minute, id`,
    [profileIds],
  );
  for (const { profileId, ...row } of weekly.rows) hours.get(profileId)?.weekly.push(row);
  const changes = await tx.query<AvailabilityChange & { profileId: number }>(
    `SELECT insider_profile_id AS "profileId", on_date::text AS "onDate",
            is_available AS "isAvailable", start_minute AS "startMinute", end_minute AS "endMinute"
     FROM insider_availability_changes
     WHERE insider_profile_id = ANY($1::int[]) AND on_date >= $2::date
     ORDER BY on_date, start_minute, id`,
    [profileIds, today],
  );
  for (const { profileId, ...row } of changes.rows) hours.get(profileId)?.changes.push(row);
  return hours;
}

export async function replaceHours(tx: Sql, profileId: number, hours: HoursRow): Promise<void> {
  await tx.query('DELETE FROM insider_availability WHERE insider_profile_id = $1', [profileId]);
  await tx.query('DELETE FROM insider_availability_changes WHERE insider_profile_id = $1', [
    profileId,
  ]);
  for (const row of hours.weekly) {
    await tx.query(
      `INSERT INTO insider_availability (insider_profile_id, weekday, start_minute, end_minute)
       VALUES ($1, $2, $3, $4)`,
      [profileId, row.weekday, row.startMinute, row.endMinute],
    );
  }
  for (const row of hours.changes) {
    await tx.query(
      `INSERT INTO insider_availability_changes
         (insider_profile_id, on_date, is_available, start_minute, end_minute)
       VALUES ($1, $2, $3, $4, $5)`,
      [profileId, row.onDate, row.isAvailable, row.startMinute, row.endMinute],
    );
  }
}

/**
 * When these people are taken, on either side of a session. A hold that ran out no longer
 * counts, unless a payment for it is still being looked up.
 */
export async function loadBusy(
  userIds: number[],
  now: Date,
  options: { exceptSessionId?: number; tx?: Sql } = {},
): Promise<(Busy & { userId: number })[]> {
  const { rows } = await (options.tx ?? sqlPool()).query<Busy & { userId: number }>(
    `SELECT person.id AS "userId", s.starts_at AS "startsAt", s.ends_at AS "endsAt"
     FROM unnest($1::int[]) AS person (id)
     JOIN insider_sessions s ON person.id IN (s.insider_user_id, s.candidate_user_id)
     WHERE s.ends_at > $2 AND s.id <> $3
       AND (s.status = 'confirmed' OR (s.status = 'held'
            AND (s.hold_expires_at > $2 OR s.payment_started_at IS NOT NULL)))
     ORDER BY s.starts_at`,
    [userIds, now, options.exceptSessionId ?? 0],
  );
  return rows;
}

// --- sessions --------------------------------------------------------------------

export interface SessionRow {
  id: number;
  insiderProfileId: number;
  insiderUserId: number;
  candidateUserId: number;
  companyId: number;
  companyName: string;
  insiderName: string;
  roleTitle: string;
  candidateName: string | null;
  minutes: number;
  startsAt: Date;
  endsAt: Date;
  pricePaise: number;
  payoutPaise: number;
  status: SessionStatus;
  note: string;
  holdExpiresAt: Date;
  paymentStartedAt: Date | null;
  chargeId: string | null;
  meetingLink: string | null;
  moveCount: number;
  moveRequestedAt: Date | null;
  cancelledBy: 'candidate' | 'insider' | 'rolish' | null;
  candidateSaysAbsentAt: Date | null;
  insiderSaysAbsentAt: Date | null;
  candidateObjectedAt: Date | null;
  insiderObjectedAt: Date | null;
  /** Why it does not settle by itself. Says nothing until the session is over. */
  waitsFor: WaitReason | null;
  settledAt: Date | null;
  hasFeedback: boolean;
  hasOpenReport: boolean;
}

/**
 * What keeps a session from settling by the clock. The candidate can answer for themselves:
 * feedback says it took place, and "they did not come" says it did not. Their silence is not
 * an answer when the insider asked to move or gave no way to join. The insider's word that
 * the candidate stayed away is not enough then either.
 */
const HAS_FEEDBACK = 'EXISTS (SELECT 1 FROM insider_feedback f WHERE f.insider_session_id = s.id)';
const WAITS_FOR = `CASE
  WHEN s.candidate_says_absent_at IS NOT NULL AND s.insider_says_absent_at IS NOT NULL
    THEN 'disputed'
  WHEN (s.candidate_says_absent_at IS NOT NULL OR s.insider_says_absent_at IS NOT NULL)
    AND (s.candidate_objected_at IS NOT NULL OR s.insider_objected_at IS NOT NULL
         OR ${HAS_FEEDBACK}) THEN 'disputed'
  WHEN s.candidate_says_absent_at IS NOT NULL OR ${HAS_FEEDBACK} THEN NULL
  WHEN s.move_requested_at IS NOT NULL THEN 'move_unanswered'
  WHEN s.meeting_link IS NULL THEN 'no_link' END`;
const HAS_OPEN_REPORT = `EXISTS (SELECT 1 FROM insider_reports r
  WHERE r.insider_session_id = s.id AND r.resolved_at IS NULL)`;

const SESSION_SELECT = `SELECT s.id, s.insider_profile_id AS "insiderProfileId",
  s.insider_user_id AS "insiderUserId", s.candidate_user_id AS "candidateUserId",
  s.company_id AS "companyId", c.name AS "companyName", p.first_name AS "insiderName",
  p.role_title AS "roleTitle", u.display_name AS "candidateName", s.minutes,
  s.starts_at AS "startsAt", s.ends_at AS "endsAt", s.price_paise AS "pricePaise",
  s.payout_paise AS "payoutPaise", s.status, s.note, s.hold_expires_at AS "holdExpiresAt",
  s.payment_started_at AS "paymentStartedAt", s.charge_id AS "chargeId",
  s.meeting_link AS "meetingLink", s.move_count AS "moveCount",
  s.move_requested_at AS "moveRequestedAt", s.cancelled_by AS "cancelledBy",
  s.candidate_says_absent_at AS "candidateSaysAbsentAt",
  s.insider_says_absent_at AS "insiderSaysAbsentAt",
  s.candidate_objected_at AS "candidateObjectedAt", s.insider_objected_at AS "insiderObjectedAt",
  ${WAITS_FOR} AS "waitsFor", s.settled_at AS "settledAt",
  ${HAS_FEEDBACK} AS "hasFeedback", ${HAS_OPEN_REPORT} AS "hasOpenReport"
  FROM insider_sessions s
  JOIN insider_profiles p ON p.id = s.insider_profile_id
  JOIN companies c ON c.id = s.company_id
  JOIN users u ON u.id = s.candidate_user_id`;

export async function loadSession(id: number, tx: Sql = sqlPool()): Promise<SessionRow | null> {
  return first(await tx.query<SessionRow>(`${SESSION_SELECT} WHERE s.id = $1`, [id]));
}

/**
 * The session, locked until the transaction ends. Every change to a session starts here.
 * Locked first and read after, so what is read is what the last change left behind.
 */
export async function lockSession(tx: Sql, id: number): Promise<SessionRow | null> {
  await tx.query('SELECT id FROM insider_sessions WHERE id = $1 FOR UPDATE', [id]);
  return loadSession(id, tx);
}

export async function loadSessionsOf(userId: number, limit: number): Promise<SessionRow[]> {
  const { rows } = await sqlPool().query<SessionRow>(
    `${SESSION_SELECT}
     WHERE (s.candidate_user_id = $1 AND (s.status <> 'expired' OR s.charge_id IS NOT NULL))
        OR (s.insider_user_id = $1 AND s.status NOT IN ('held', 'expired'))
     ORDER BY s.starts_at DESC, s.id DESC LIMIT $2`,
    [userId, limit],
  );
  return rows;
}

/** An insider, or somebody on either side of a session, whatever became of it. */
export async function loadHasPlace(userId: number): Promise<boolean> {
  const { rows } = await sqlPool().query<{ has: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM insider_profiles WHERE user_id = $1 AND deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM insider_sessions s
                    WHERE (s.candidate_user_id = $1 AND (s.status <> 'expired' OR s.charge_id IS NOT NULL))
                       OR (s.insider_user_id = $1 AND s.status NOT IN ('held', 'expired'))) AS has`,
    [userId],
  );
  return rows[0]?.has ?? false;
}

export async function insertHold(
  tx: Sql,
  values: {
    insiderProfileId: number;
    insiderUserId: number;
    candidateUserId: number;
    companyId: number;
    minutes: number;
    startsAt: Date;
    pricePaise: number;
    payoutPaise: number;
    isLive: boolean;
    note: string;
    holdExpiresAt: Date;
    now: Date;
  },
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO insider_sessions (insider_profile_id, insider_user_id, candidate_user_id,
         company_id, minutes, starts_at, ends_at, price_paise, payout_paise, note,
         hold_expires_at, created_at, is_live)
       VALUES ($1, $2, $3, $4, $5::int, $6::timestamptz,
         $6::timestamptz + make_interval(mins => $5::int), $7, $8, $9,
         $10, $11, $12)
       RETURNING id`,
      [
        values.insiderProfileId,
        values.insiderUserId,
        values.candidateUserId,
        values.companyId,
        values.minutes,
        values.startsAt,
        values.pricePaise,
        values.payoutPaise,
        values.note,
        values.holdExpiresAt,
        values.now,
        values.isLive,
      ],
    ),
  );
  return (row as { id: number }).id;
}

export async function countHoldsSince(tx: Sql, candidateUserId: number, since: Date) {
  const row = first(
    await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM insider_sessions
       WHERE candidate_user_id = $1 AND created_at > $2`,
      [candidateUserId, since],
    ),
  );
  return row?.n ?? 0;
}

/**
 * End the holds of these people that ran out and that nobody tried to pay for. The database
 * counts a hold as taking its time until it is ended, so this comes before taking any slot.
 */
export async function expireRunOutHolds(tx: Sql, userIds: number[], now: Date): Promise<void> {
  await tx.query(
    `UPDATE insider_sessions SET status = 'expired', updated_at = now()
     WHERE status = 'held' AND payment_started_at IS NULL AND hold_expires_at <= $2
       AND (insider_user_id = ANY($1::int[]) OR candidate_user_id = ANY($1::int[]))`,
    [userIds, now],
  );
}

/** End every hold this candidate has not tried to pay for. */
export async function expireOwnHolds(tx: Sql, candidateUserId: number): Promise<void> {
  await tx.query(
    `UPDATE insider_sessions SET status = 'expired', updated_at = now()
     WHERE status = 'held' AND payment_started_at IS NULL AND candidate_user_id = $1`,
    [candidateUserId],
  );
}

export async function expireSession(tx: Sql, id: number): Promise<void> {
  await tx.query(
    `UPDATE insider_sessions SET status = 'expired', updated_at = now()
     WHERE id = $1 AND status = 'held'`,
    [id],
  );
}

export async function expireHoldsOfInsider(tx: Sql, profileId: number): Promise<void> {
  await tx.query(
    `UPDATE insider_sessions SET status = 'expired', updated_at = now()
     WHERE insider_profile_id = $1 AND status = 'held'`,
    [profileId],
  );
}

/** Set some columns of one session. The names come from this module, never from input. */
export async function updateSession(
  tx: Sql,
  id: number,
  values: Partial<{
    status: SessionStatus;
    candidate_agreed_at: Date;
    payment_started_at: Date | null;
    charge_id: string;
    charge_checked_at: Date;
    charge_looked_at: Date;
    paid_at: Date;
    meeting_link: string;
    starts_at: Date;
    ends_at: Date;
    move_count: number;
    move_requested_at: Date | null;
    cancelled_by: string;
    candidate_says_absent_at: Date;
    insider_says_absent_at: Date;
    candidate_objected_at: Date;
    insider_objected_at: Date;
    settled_at: Date;
    day_reminder_sent_at: null;
    hour_reminder_sent_at: null;
  }>,
): Promise<void> {
  const columns = Object.keys(values);
  await tx.query(
    `UPDATE insider_sessions
     SET ${columns.map((column, index) => `${column} = $${index + 2}`).join(', ')},
         updated_at = now()
     WHERE id = $1`,
    [id, ...Object.values(values)],
  );
}

const ids = (rows: { id: number }[]) => rows.map((row) => row.id);

export async function loadUpcomingIds(profileId: number, now: Date): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM insider_sessions
     WHERE insider_profile_id = $1 AND status = 'confirmed' AND starts_at > $2 ORDER BY id`,
    [profileId, now],
  );
  return ids(rows);
}

/**
 * What a candidate can still cancel: sessions to come, and those the insider asked to move
 * and nobody spoke about since (`canStillCancel`).
 */
export async function loadComingBookings(candidateUserId: number, now: Date): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT s.id FROM insider_sessions s
     WHERE s.candidate_user_id = $1 AND s.status = 'confirmed'
       AND (s.starts_at > $2 OR (s.move_requested_at IS NOT NULL AND NOT ${HAS_FEEDBACK}
                                 AND NOT ${HAS_OPEN_REPORT}))
     ORDER BY s.id`,
    [candidateUserId, now],
  );
  return ids(rows);
}

/** Sessions sold as one company's, and those of whoever is checked at it now. */
const AT_COMPANY = `(s.company_id = $1 OR EXISTS (
  SELECT 1 FROM insider_profiles p WHERE p.id = s.insider_profile_id AND p.company_id = $1))`;

export async function expireHoldsAtCompany(tx: Sql, companyId: number): Promise<void> {
  await tx.query(
    `UPDATE insider_sessions s SET status = 'expired', updated_at = now()
     WHERE ${AT_COMPANY} AND s.status = 'held'`,
    [companyId],
  );
}

export async function loadUpcomingIdsAtCompany(companyId: number, now: Date): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT s.id FROM insider_sessions s
     WHERE ${AT_COMPANY} AND s.status = 'confirmed' AND s.starts_at > $2 ORDER BY s.id`,
    [companyId, now],
  );
  return ids(rows);
}

/**
 * Holds that ran out, and ended ones whose payment may still arrive: looked at each time in the
 * first hour, and every six hours after it.
 */
export async function loadHoldsToEnd(now: Date, limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM insider_sessions
     WHERE hold_expires_at <= $1 AND (status = 'held'
       OR (status = 'expired' AND payment_started_at IS NOT NULL AND charge_id IS NULL
           AND charge_checked_at IS NULL
           AND (hold_expires_at > $1::timestamptz - interval '1 hour' OR charge_looked_at IS NULL
                OR charge_looked_at <= $1::timestamptz - interval '6 hours')))
     ORDER BY hold_expires_at, id LIMIT $2`,
    [now, limit],
  );
  return ids(rows);
}

export interface ReminderRow {
  id: number;
  insiderUserId: number;
  candidateUserId: number;
  startsAt: Date;
  hasLink: boolean;
  isMoveRequested: boolean;
}

/** Take the reminders that are due. Taken before they are sent, so none is sent twice. */
export async function claimReminders(kind: 'day' | 'hour', now: Date): Promise<ReminderRow[]> {
  const [column, from, until] =
    kind === 'day'
      ? ['day_reminder_sent_at', '1 hour', '24 hours']
      : ['hour_reminder_sent_at', '0 hours', '1 hour'];
  const { rows } = await sqlPool().query<ReminderRow>(
    `UPDATE insider_sessions SET ${column} = $1, updated_at = now()
     WHERE status = 'confirmed' AND ${column} IS NULL
       AND starts_at > $1::timestamptz + $2::interval AND starts_at <= $1::timestamptz + $3::interval
     RETURNING id, insider_user_id AS "insiderUserId", candidate_user_id AS "candidateUserId",
       starts_at AS "startsAt", meeting_link IS NOT NULL AS "hasLink",
       move_requested_at IS NOT NULL AS "isMoveRequested"`,
    [now, from, until],
  );
  return rows;
}

/** Sessions that ended, or were last disputed, before `before`, and wait for nobody. */
export async function loadIdsToSettle(before: Date, limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT s.id FROM insider_sessions s
     WHERE s.status = 'confirmed'
       AND greatest(s.ends_at, s.candidate_says_absent_at, s.insider_says_absent_at) <= $1
       AND NOT ${HAS_OPEN_REPORT} AND (${WAITS_FOR}) IS NULL
     ORDER BY s.ends_at, s.id LIMIT $2`,
    [before, limit],
  );
  return ids(rows);
}

export interface WaitingRow {
  sessionId: number;
  reason: WaitReason | 'payment_unchecked';
  insiderId: number;
  startsAt: Date;
  pricePaise: number;
  payoutPaise: number;
  candidateSaysAbsent: boolean;
  insiderSaysAbsent: boolean;
  candidateObjected: boolean;
  insiderObjected: boolean;
  hasFeedback: boolean;
}

/**
 * What only a person can end: disputed sessions at once, sessions nobody spoke about once
 * they ended before `silentSince`, and, with payments off, holds whose payment cannot be
 * looked up.
 */
export async function loadWaiting(
  filter: { now: Date; silentSince: Date; arePaymentsOff: boolean },
  limit: number,
): Promise<WaitingRow[]> {
  const { rows } = await sqlPool().query<WaitingRow>(
    `SELECT * FROM (
       SELECT s.id AS "sessionId",
         CASE s.status WHEN 'held' THEN 'payment_unchecked' ELSE ${WAITS_FOR} END AS reason,
         s.insider_profile_id AS "insiderId", s.starts_at AS "startsAt",
         s.price_paise AS "pricePaise", s.payout_paise AS "payoutPaise",
         s.candidate_says_absent_at IS NOT NULL AS "candidateSaysAbsent",
         s.insider_says_absent_at IS NOT NULL AS "insiderSaysAbsent",
         s.candidate_objected_at IS NOT NULL AS "candidateObjected",
         s.insider_objected_at IS NOT NULL AS "insiderObjected",
         ${HAS_FEEDBACK} AS "hasFeedback", s.ends_at <= $2 AS "isLongOver"
       FROM insider_sessions s
       WHERE s.status = 'confirmed'
          OR ($3 AND s.status = 'held' AND s.payment_started_at IS NOT NULL
              AND s.hold_expires_at <= $1)) AS waiting
     WHERE reason IN ('disputed', 'payment_unchecked') OR (reason IS NOT NULL AND "isLongOver")
     ORDER BY "startsAt", "sessionId" LIMIT $4`,
    [filter.now, filter.silentSince, filter.arePaymentsOff, limit],
  );
  return rows;
}

// --- feedback and reports ----------------------------------------------------------

export async function insertFeedback(
  tx: Sql,
  values: { sessionId: number; rating: number; referralAnswer: ReferralAnswer; comment: string },
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `INSERT INTO insider_feedback (insider_session_id, rating, referral_answer, comment)
     VALUES ($1, $2, $3, $4) ON CONFLICT (insider_session_id) DO NOTHING`,
    [values.sessionId, values.rating, values.referralAnswer, values.comment],
  );
  return rowCount === 1;
}

export async function insertReport(
  tx: Sql,
  values: {
    reporterUserId: number;
    aboutUserId: number;
    sessionId: number | null;
    category: ReportCategory;
    details: string;
    now: Date;
  },
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO insider_reports (reporter_user_id, about_user_id, insider_session_id, category,
         details, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [
        values.reporterUserId,
        values.aboutUserId,
        values.sessionId,
        values.category,
        values.details,
        values.now,
      ],
    ),
  );
  return (row as { id: number }).id;
}

export async function countReportsSince(tx: Sql, userId: number, since: Date): Promise<number> {
  const row = first(
    await tx.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM insider_reports
       WHERE reporter_user_id = $1 AND created_at > $2`,
      [userId, since],
    ),
  );
  return row?.n ?? 0;
}

export interface ReportRow {
  id: number;
  category: ReportCategory;
  details: string;
  createdAt: Date;
  reporterUserId: number;
  aboutUserId: number;
  /** The insider profile it concerns, whichever side reported. */
  insiderId: number | null;
  isSuspended: boolean;
  sessionId: number | null;
  sessionStatus: SessionStatus | null;
  startsAt: Date | null;
  pricePaise: number | null;
  payoutPaise: number | null;
  candidateSaysAbsent: boolean;
  insiderSaysAbsent: boolean;
  candidateObjected: boolean;
  insiderObjected: boolean;
  resolvedAt: Date | null;
  resolution: string | null;
  resolvedBy: string | null;
}

export async function loadReports(includeResolved: boolean, limit: number): Promise<ReportRow[]> {
  const { rows } = await sqlPool().query<ReportRow>(
    `SELECT r.id, r.category, r.details, r.created_at AS "createdAt",
       r.reporter_user_id AS "reporterUserId", r.about_user_id AS "aboutUserId",
       p.id AS "insiderId", p.suspended_at IS NOT NULL AS "isSuspended",
       s.id AS "sessionId", s.status AS "sessionStatus", s.starts_at AS "startsAt",
       s.price_paise AS "pricePaise", s.payout_paise AS "payoutPaise",
       s.candidate_says_absent_at IS NOT NULL AS "candidateSaysAbsent",
       s.insider_says_absent_at IS NOT NULL AS "insiderSaysAbsent",
       s.candidate_objected_at IS NOT NULL AS "candidateObjected",
       s.insider_objected_at IS NOT NULL AS "insiderObjected",
       r.resolved_at AS "resolvedAt", r.resolution, r.resolved_by AS "resolvedBy"
     FROM insider_reports r
     LEFT JOIN insider_sessions s ON s.id = r.insider_session_id
     LEFT JOIN insider_profiles p ON p.user_id = coalesce(s.insider_user_id, r.about_user_id)
     WHERE $1 OR r.resolved_at IS NULL
     ORDER BY r.resolved_at IS NOT NULL, r.created_at, r.id LIMIT $2`,
    [includeResolved, limit],
  );
  return rows;
}

/** One side of a report. The name is the one they gave Rolish; null when they gave none. */
export interface ReportPerson {
  name: string | null;
  /** Null: the candidate's side. */
  insider: { roleTitle: string; companyName: string | null } | null;
}

export async function loadReportNames(
  reportIds: number[],
): Promise<Map<number, { by: ReportPerson; about: ReportPerson }>> {
  const { rows } = await sqlPool().query<{
    id: number;
    isByInsider: boolean;
    insiderName: string | null;
    roleTitle: string | null;
    companyName: string | null;
    candidateName: string | null;
  }>(
    `SELECT r.id, x.insider_user_id = r.reporter_user_id AS "isByInsider",
       p.first_name AS "insiderName", p.role_title AS "roleTitle", c.name AS "companyName",
       u.display_name AS "candidateName"
     FROM insider_reports r
     LEFT JOIN insider_sessions s ON s.id = r.insider_session_id
     CROSS JOIN LATERAL (SELECT coalesce(s.insider_user_id, r.about_user_id) AS insider_user_id) x
     LEFT JOIN insider_profiles p ON p.user_id = x.insider_user_id
     LEFT JOIN companies c ON c.id = p.company_id
     LEFT JOIN users u ON u.id = CASE WHEN x.insider_user_id = r.reporter_user_id
       THEN r.about_user_id ELSE r.reporter_user_id END
     WHERE r.id = ANY($1::int[])`,
    [reportIds],
  );
  return new Map(
    rows.map((row) => {
      const insider: ReportPerson = {
        name: row.insiderName || null,
        insider: { roleTitle: row.roleTitle ?? '', companyName: row.companyName },
      };
      const candidate: ReportPerson = { name: row.candidateName || null, insider: null };
      return [
        row.id,
        row.isByInsider ? { by: insider, about: candidate } : { by: candidate, about: insider },
      ];
    }),
  );
}

export async function lockReport(
  tx: Sql,
  id: number,
): Promise<{ sessionId: number | null; category: ReportCategory; isResolved: boolean } | null> {
  return first(
    await tx.query<{ sessionId: number | null; category: ReportCategory; isResolved: boolean }>(
      `SELECT category, insider_session_id AS "sessionId", resolved_at IS NOT NULL AS "isResolved"
       FROM insider_reports WHERE id = $1 FOR UPDATE`,
      [id],
    ),
  );
}

export async function resolveReportRow(
  tx: Sql,
  id: number,
  values: { resolution: string; by: string; now: Date },
): Promise<void> {
  await tx.query(
    `UPDATE insider_reports SET resolved_at = $2, resolution = $3, resolved_by = $4,
       updated_at = now() WHERE id = $1`,
    [id, values.now, values.resolution, values.by],
  );
}

/** False once the account is closed. Held until the transaction ends, so it cannot close meanwhile. */
export async function lockOpenAccount(tx: Sql, userId: number): Promise<boolean> {
  const { rowCount } = await tx.query(
    'SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL FOR SHARE',
    [userId],
  );
  return rowCount === 1;
}

/**
 * What a deleted account could not give up at once: the link of a session that was not
 * settled (without it nobody could tell that the insider was there), and the words of a
 * report nobody had decided.
 */
export async function forgetWordsOfClosed(): Promise<void> {
  await sqlPool().query(
    `UPDATE insider_sessions s SET meeting_link = NULL, updated_at = now() FROM users u
     WHERE u.id = s.insider_user_id AND u.deleted_at IS NOT NULL
       AND s.status <> 'confirmed' AND s.meeting_link IS NOT NULL`,
  );
  await sqlPool().query(
    `UPDATE insider_reports r SET details = '', updated_at = now() FROM users u
     WHERE u.id = r.reporter_user_id AND u.deleted_at IS NOT NULL
       AND r.resolved_at IS NOT NULL AND r.details <> ''`,
  );
}

/** Rolish owes this insider money, or may once a session they gave is settled. */
export async function isStillOwed(userId: number): Promise<boolean> {
  const { rows } = await sqlPool().query<{ isOwed: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM insider_sessions
                    WHERE insider_user_id = $1 AND status = 'confirmed')
         OR EXISTS (SELECT 1 FROM insider_payouts WHERE user_id = $1 AND status = 'sending')
         OR COALESCE((SELECT sum(amount_paise) FROM ledger_entries
                      WHERE account = 'insider_payable' AND user_id = $1), 0) <> 0 AS "isOwed"`,
    [userId],
  );
  return rows[0]?.isOwed === true;
}

export interface FoundInsider {
  insiderId: number;
  firstName: string;
  roleTitle: string;
  companyName: string | null;
  isSuspended: boolean;
  /** The newest session, to open it. */
  lastSessionId: number | null;
  sessions: number;
}

/** Insiders by a part of their company's name, or, with none, the ones suspended now. */
export async function loadInsiders(pattern: string | null): Promise<FoundInsider[]> {
  const { rows } = await sqlPool().query<FoundInsider>(
    `SELECT p.id AS "insiderId", p.first_name AS "firstName", p.role_title AS "roleTitle",
       c.name AS "companyName", p.suspended_at IS NOT NULL AS "isSuspended",
       (SELECT max(s.id) FROM insider_sessions s WHERE s.insider_profile_id = p.id)
         AS "lastSessionId",
       (SELECT count(*)::int FROM insider_sessions s WHERE s.insider_profile_id = p.id)
         AS sessions
     FROM insider_profiles p LEFT JOIN companies c ON c.id = p.company_id
     WHERE p.deleted_at IS NULL
       AND CASE WHEN $1::varchar IS NULL THEN p.suspended_at IS NOT NULL
           ELSE c.name ILIKE $1 END
     ORDER BY c.name, p.first_name, p.id LIMIT 50`,
    [pattern],
  );
  return rows;
}

// --- a person's own notes about a session ----------------------------------------

export async function saveNote(
  tx: Sql,
  { userId, sessionId, body }: { userId: number; sessionId: number; body: string },
): Promise<void> {
  if (!body) {
    await tx.query(
      'DELETE FROM insider_session_notes WHERE insider_session_id = $1 AND user_id = $2',
      [sessionId, userId],
    );
    return;
  }
  await tx.query(
    `INSERT INTO insider_session_notes (insider_session_id, user_id, body) VALUES ($1, $2, $3)
     ON CONFLICT (insider_session_id, user_id)
     DO UPDATE SET body = EXCLUDED.body, updated_at = now()`,
    [sessionId, userId, body],
  );
}

/** Only ever the caller's own. */
export async function loadNote(userId: number, sessionId: number): Promise<string> {
  const row = first(
    await sqlPool().query<{ body: string }>(
      `SELECT body FROM insider_session_notes WHERE insider_session_id = $1 AND user_id = $2`,
      [sessionId, userId],
    ),
  );
  return row?.body ?? '';
}
