import { first, sqlPool, type Sql } from '@/lib/db/tx';
import type {
  Language,
  ReferralAnswer,
  ReportCategory,
  SessionMinutes,
  SessionStatus,
  Topic,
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

const COMPANY_COLUMNS = `c.id, c.name,
  array_remove(ARRAY[c.email_domain, c.website_domain]::text[], NULL) AS domains`;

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
  firstName: string;
  roleTitle: string;
  about: string;
  topics: Topic[];
  languages: Language[];
  sessionMinutes: SessionMinutes[];
  workEmailCheckedAt: Date | null;
  termsVersion: string;
  isPaused: boolean;
  suspendedAt: Date | null;
  deletedAt: Date | null;
}

const PROFILE_COLUMNS = `p.id, p.user_id AS "userId", p.company_id AS "companyId",
  c.name AS "companyName", p.first_name AS "firstName", p.role_title AS "roleTitle", p.about,
  p.topics, p.languages, p.session_minutes AS "sessionMinutes",
  p.work_email_checked_at AS "workEmailCheckedAt", p.terms_version AS "termsVersion",
  p.is_paused AS "isPaused", p.suspended_at AS "suspendedAt", p.deleted_at AS "deletedAt"`;
const PROFILE_FROM = 'FROM insider_profiles p LEFT JOIN companies c ON c.id = p.company_id';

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

/** Open to bookings: checked since `checkedSince`, not paused, suspended or stopped. */
const LISTED = `p.deleted_at IS NULL AND p.suspended_at IS NULL AND NOT p.is_paused
  AND p.work_email_checked_at > $1
  AND EXISTS (SELECT 1 FROM users u
              WHERE u.id = p.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL)`;

export async function loadListedProfile(
  id: number,
  checkedSince: Date,
  tx: Sql = sqlPool(),
): Promise<ProfileRow | null> {
  return first(
    await tx.query<ProfileRow>(
      `SELECT ${PROFILE_COLUMNS} ${PROFILE_FROM} WHERE ${LISTED} AND p.id = $2`,
      [checkedSince, id],
    ),
  );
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
    | 'termsVersion'
  >,
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO insider_profiles (user_id, first_name, role_title, about, topics, languages,
       session_minutes, terms_version, terms_accepted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (user_id) DO UPDATE SET
       first_name = EXCLUDED.first_name, role_title = EXCLUDED.role_title, about = EXCLUDED.about,
       topics = EXCLUDED.topics, languages = EXCLUDED.languages,
       session_minutes = EXCLUDED.session_minutes,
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
       updated_at = now()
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

/** Stop. The company stays, so its other people still cannot be shown to this person. */
export async function stopProfile(tx: Sql, userId: number, now: Date): Promise<number | null> {
  const row = first(
    await tx.query<{ id: number }>(
      `UPDATE insider_profiles SET deleted_at = $2, work_email_hash = NULL,
         work_email_checked_at = NULL, is_paused = false, updated_at = now()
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
  settledAt: Date | null;
  hasFeedback: boolean;
  hasOpenReport: boolean;
}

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
  s.insider_says_absent_at AS "insiderSaysAbsentAt", s.settled_at AS "settledAt",
  EXISTS (SELECT 1 FROM insider_feedback f WHERE f.insider_session_id = s.id) AS "hasFeedback",
  EXISTS (SELECT 1 FROM insider_reports r
          WHERE r.insider_session_id = s.id AND r.resolved_at IS NULL) AS "hasOpenReport"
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
    note: string;
    holdExpiresAt: Date;
    now: Date;
  },
): Promise<number> {
  const row = first(
    await tx.query<{ id: number }>(
      `INSERT INTO insider_sessions (insider_profile_id, insider_user_id, candidate_user_id,
         company_id, minutes, starts_at, ends_at, price_paise, payout_paise, note,
         hold_expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5::int, $6::timestamptz,
         $6::timestamptz + make_interval(mins => $5::int), $7, $8, $9,
         $10, $11)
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

/** End holds nobody tried to pay for: those that ran out, and any other of this candidate. */
export async function expireUnpaidHolds(
  tx: Sql,
  people: { insiderUserId: number; candidateUserId: number },
  now: Date,
): Promise<void> {
  await tx.query(
    `UPDATE insider_sessions SET status = 'expired', updated_at = now()
     WHERE status = 'held' AND payment_started_at IS NULL
       AND (candidate_user_id = $2
            OR (hold_expires_at <= $3 AND (insider_user_id IN ($1, $2) OR candidate_user_id = $1)))`,
    [people.insiderUserId, people.candidateUserId, now],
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
    paid_at: Date;
    meeting_link: string;
    starts_at: Date;
    ends_at: Date;
    move_count: number;
    move_requested_at: Date | null;
    cancelled_by: string;
    candidate_says_absent_at: Date;
    insider_says_absent_at: Date;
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

/** Holds that ran out, and ended ones whose payment may still arrive. */
export async function loadHoldsToEnd(now: Date, limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT id FROM insider_sessions
     WHERE hold_expires_at <= $1 AND (status = 'held'
       OR (status = 'expired' AND payment_started_at IS NOT NULL AND charge_id IS NULL
           AND charge_checked_at IS NULL))
     ORDER BY hold_expires_at, id LIMIT $2`,
    [now, limit],
  );
  return ids(rows);
}

/** Take the reminders that are due. Taken before they are sent, so none is sent twice. */
export async function claimReminders(
  kind: 'day' | 'hour',
  now: Date,
): Promise<
  { id: number; insiderUserId: number; candidateUserId: number; startsAt: Date; hasLink: boolean }[]
> {
  const [column, from, until] =
    kind === 'day'
      ? ['day_reminder_sent_at', '1 hour', '24 hours']
      : ['hour_reminder_sent_at', '0 hours', '1 hour'];
  const { rows } = await sqlPool().query<{
    id: number;
    insiderUserId: number;
    candidateUserId: number;
    startsAt: Date;
    hasLink: boolean;
  }>(
    `UPDATE insider_sessions SET ${column} = $1, updated_at = now()
     WHERE status = 'confirmed' AND ${column} IS NULL
       AND starts_at > $1::timestamptz + $2::interval AND starts_at <= $1::timestamptz + $3::interval
     RETURNING id, insider_user_id AS "insiderUserId", candidate_user_id AS "candidateUserId",
       starts_at AS "startsAt", meeting_link IS NOT NULL AS "hasLink"`,
    [now, from, until],
  );
  return rows;
}

/** Sessions that ended, or were last disputed, before `before`, with no report open. */
export async function loadIdsToSettle(before: Date, limit: number): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT s.id FROM insider_sessions s
     WHERE s.status = 'confirmed'
       AND greatest(s.ends_at, s.candidate_says_absent_at, s.insider_says_absent_at) <= $1
       AND NOT EXISTS (SELECT 1 FROM insider_reports r
                       WHERE r.insider_session_id = s.id AND r.resolved_at IS NULL)
     ORDER BY s.ends_at, s.id LIMIT $2`,
    [before, limit],
  );
  return ids(rows);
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

export async function lockReport(
  tx: Sql,
  id: number,
): Promise<{ sessionId: number | null; isResolved: boolean } | null> {
  return first(
    await tx.query<{ sessionId: number | null; isResolved: boolean }>(
      `SELECT insider_session_id AS "sessionId", resolved_at IS NOT NULL AS "isResolved"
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
