import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
  inArray,
} from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies, interviews, offers, pitches, roles, users } from '@/lib/db/schema';
import { COMPANY_IS_REVIEWED } from '@/modules/companies';
import {
  applicationAnswers,
  applicationEvents,
  applicationMessages,
  applicationNotes,
  applications,
  type ApplicationSource,
  type ApplicationStage,
  type MessageSide,
} from './schema';
import { hasWordStarting, hasWordStartingInText } from './word-start';
import { workedOf } from './background';
import {
  NOT_NARROWED,
  type Alike,
  type AnswerCount,
  type ApplicantSort,
  type Asked,
  type Narrowing,
} from './narrow';
import { ALL_STATES, needsOf, stateKey, type ApplicationState } from './next-move';
import { MESSAGES_SHOWN, NOTES_SHOWN, ROLE_APPLICATIONS_SHOWN } from './types';

/**
 * Database access for applications, the pipeline, notes and message threads.
 *
 * The hiring-side reads here select named columns from `applications` and nothing from
 * a candidate's profile, preferences, matches, tracker, groups or private figures. That
 * is how "the hiring side sees only what the candidate sent" is kept: there is no
 * function in this file that could return anything else. Every hiring-side function
 * takes the company id from the guard and filters on it; every candidate-side function
 * takes the candidate's own id and filters on that, and none of them reads notes.
 */

/** The resume they sent without its bullet points: the jobs, the employers and the dates. */
const RESUME_OUTLINE = sql<string>`regexp_replace(${applications.resumeBody}, '\\n\\s*[•*-]\\s[^\\n]*', '', 'g')`;

/** What the candidate ticked to share with this application, and nothing newer. */
const SHARED = {
  noticeDays: applications.sharedNoticeDays,
  city: applications.sharedCity,
  isOpenToMove: applications.isOpenToMove,
};

// --- taking an application in ------------------------------------------------

export interface NewApplication {
  roleId: number;
  companyId: number;
  candidateUserId: number;
  pitchId: number;
  source: ApplicationSource;
  candidateName: string;
  emailSubject: string;
  emailBody: string;
  caseStudyTitle: string | null;
  caseStudyBody: string;
  resumeBody: string;
  voiceIntroId: number | null;
  contentHash: string;
  sharedNoticeDays: number | null;
  sharedCity: string | null;
  isOpenToMove: boolean;
}

/** Insert once per pitch (and per candidate and role). Returns the id and whether it is new. */
export async function insertApplication(
  tx: DbOrTx,
  values: NewApplication,
  now: Date,
): Promise<{ id: number; created: boolean }> {
  const [row] = await tx
    .insert(applications)
    .values({
      ...values,
      ...workedOf(values.resumeBody, now),
      stageChangedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: applications.id });
  if (row) {
    await tx
      .insert(applicationEvents)
      .values({ applicationId: row.id, kind: 'received', occurredAt: now });
    return { id: row.id, created: true };
  }
  const [existing] = await tx
    .select({ id: applications.id })
    .from(applications)
    .where(
      and(
        eq(applications.candidateUserId, values.candidateUserId),
        eq(applications.roleId, values.roleId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('Application row was not created.');
  return { id: existing.id, created: false };
}

/**
 * Pitches sent after `since` that may become applications and are not yet, oldest first:
 * the candidate was told, what they approved is known, the company is reviewed, and it
 * had someone verified when the pitch went. All of it is asked here, so pitches that can
 * never be taken in do not crowd out those that can.
 */
export async function loadPitchesToTakeIn(
  since: Date,
): Promise<{ pitchId: number; userId: number }[]> {
  return getDb()
    .select({ pitchId: pitches.id, userId: pitches.userId })
    .from(pitches)
    .innerJoin(companies, eq(companies.id, pitches.companyId))
    .where(
      and(
        gt(pitches.sentAt, since),
        isNull(pitches.deletedAt),
        eq(pitches.isRolishNoticeShown, true),
        isNotNull(pitches.approvedCandidateName),
        isNull(companies.deletedAt),
        COMPANY_IS_REVIEWED,
        // A pitch for a job the candidate added, or for none, answers no role of the company's.
        sql`NOT EXISTS (SELECT 1 FROM roles r
          WHERE r.id = ${pitches.roleId} AND r.owner_user_id IS NOT NULL)`,
        sql`EXISTS (SELECT 1 FROM users u JOIN hiring_profiles h ON h.user_id = u.id
          WHERE u.company_id = ${pitches.companyId} AND u.kind = 'hiring'
            AND u.is_work_email_verified AND u.deleted_at IS NULL
            AND h.work_email_verified_at <= ${pitches.sentAt})`,
        sql`NOT EXISTS (SELECT 1 FROM applications a
          WHERE a.pitch_id = ${pitches.id}
            OR (a.candidate_user_id = ${pitches.userId} AND a.role_id = ${pitches.roleId}))`,
      ),
    )
    .orderBy(asc(pitches.sentAt), asc(pitches.id))
    .limit(500);
}

// --- hiring side: narrow reads -----------------------------------------------

/** Everything a hiring user may be shown about an application. Nothing else is selected. */
const hiringColumns = {
  applicationId: applications.id,
  roleId: applications.roleId,
  roleTitle: roles.title,
  roleIsOpen: sql<boolean>`${roles.closedAt} IS NULL`,
  candidateName: applications.candidateName,
  stage: applications.stage,
  stageChangedAt: applications.stageChangedAt,
  source: applications.source,
  receivedAt: applications.createdAt,
  emailSubject: applications.emailSubject,
  emailBody: applications.emailBody,
  caseStudyTitle: applications.caseStudyTitle,
  caseStudyBody: applications.caseStudyBody,
  resumeBody: applications.resumeBody,
  shared: SHARED,
  // Only while the recording is still there: the candidate can delete it.
  hasVoiceIntro: sql<boolean>`EXISTS (SELECT 1 FROM voice_intros v
    WHERE v.id = "applications"."voice_intro_id" AND v.deleted_at IS NULL)`,
};

export async function loadCompanyApplication(companyId: number, applicationId: number, now: Date) {
  const { isUnanswered, interview, offer } = stateColumns(now);
  const [row] = await getDb()
    .select({ ...hiringColumns, isUnanswered, interview, offer })
    .from(applications)
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .where(and(eq(applications.id, applicationId), eq(applications.companyId, companyId)))
    .limit(1);
  return row ?? null;
}

export async function loadRoleApplications(companyId: number, roleId: number) {
  return getDb()
    .select({
      applicationId: applications.id,
      candidateName: applications.candidateName,
      stage: applications.stage,
      source: applications.source,
      receivedAt: applications.createdAt,
      stageChangedAt: applications.stageChangedAt,
      // The outer table is named in full: a bare "id" would mean the inner table's own.
      noteCount: sql<number>`(SELECT count(*)::int FROM application_notes n
        WHERE n.application_id = "applications"."id" AND n.deleted_at IS NULL)`,
      unreadFromCandidate: sql<number>`(SELECT count(*)::int FROM application_messages m
        WHERE m.application_id = "applications"."id" AND m.sender_side = 'candidate'
          AND m.seen_at IS NULL)`,
    })
    .from(applications)
    .where(and(eq(applications.companyId, companyId), eq(applications.roleId, roleId)))
    .orderBy(desc(applications.createdAt), desc(applications.id))
    .limit(ROLE_APPLICATIONS_SHOWN);
}

export async function companyOwnsRole(companyId: number, roleId: number): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.id, roleId), eq(roles.companyId, companyId), isNull(roles.ownerUserId)))
    .limit(1);
  return row !== undefined;
}

/** Row lock for a change to one application of this company. */
export async function lockCompanyApplication(tx: DbOrTx, companyId: number, applicationId: number) {
  const [row] = await tx
    .select({
      id: applications.id,
      stage: applications.stage,
      // For the notice and the voice intro only. Never returned to a hiring user.
      candidateUserId: applications.candidateUserId,
      pitchId: applications.pitchId,
      voiceIntroId: applications.voiceIntroId,
    })
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.companyId, companyId)))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function updateStage(
  tx: DbOrTx,
  applicationId: number,
  stage: ApplicationStage,
  now: Date,
): Promise<void> {
  await tx
    .update(applications)
    .set({ stage, stageChangedAt: now, updatedAt: now })
    .where(eq(applications.id, applicationId));
}

/** Waiting for an answer, or booked and not begun. */
const openInterviewsOf = (applicationId: number, now: Date) =>
  and(
    eq(interviews.applicationId, applicationId),
    sql`(${interviews.status} IN ('proposed', 'change_asked')
      OR (${interviews.status} = 'booked' AND ${interviews.startsAt} > ${now}))`,
  );

/**
 * End the interviews of an application that is closing: the ones waiting for an answer and
 * the booked ones that have not begun. The caller has locked the application.
 */
export async function cancelInterviewsOf(tx: DbOrTx, applicationId: number, now: Date) {
  return tx
    .update(interviews)
    .set({
      status: 'cancelled',
      cancelledBy: 'hiring',
      sequence: sql`${interviews.sequence} + 1`,
      updatedAt: now,
    })
    .where(openInterviewsOf(applicationId, now))
    .returning({ id: interviews.id, startsAt: interviews.startsAt });
}

/** Whether `cancelInterviewsOf` would find anything: an interview that is still to come. */
export async function hasOpenInterviews(
  tx: DbOrTx,
  applicationId: number,
  now: Date,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: interviews.id })
    .from(interviews)
    .where(openInterviewsOf(applicationId, now))
    .limit(1);
  return row !== undefined;
}

export async function insertStageEvent(
  tx: DbOrTx,
  applicationId: number,
  stage: ApplicationStage,
  /** From when the candidate is shown it. A little ahead while the team can take it back. */
  at: Date,
  /** The team's own line with a decline. */
  note: string | null = null,
): Promise<number> {
  // One still held is behind this one: it is shown now, so they are always read in order.
  const now = new Date(Math.min(at.getTime(), Date.now()));
  await tx
    .update(applicationEvents)
    .set({ occurredAt: now })
    .where(
      and(
        eq(applicationEvents.applicationId, applicationId),
        gt(applicationEvents.occurredAt, now),
      ),
    );
  const [row] = await tx
    .insert(applicationEvents)
    .values({ applicationId, kind: 'stage_changed', stage, note, occurredAt: at })
    .returning({ id: applicationEvents.id });
  if (!row) throw new Error('Event row was not created.');
  return row.id;
}

/** Take back a stage move the candidate has not been shown yet. False when they have been. */
export async function deleteUntoldEvent(
  tx: DbOrTx,
  applicationId: number,
  stage: ApplicationStage,
  now: Date,
): Promise<boolean> {
  const gone = await tx
    .delete(applicationEvents)
    .where(
      and(
        eq(applicationEvents.applicationId, applicationId),
        eq(applicationEvents.kind, 'stage_changed'),
        eq(applicationEvents.stage, stage),
        gt(applicationEvents.occurredAt, now),
      ),
    )
    .returning({ id: applicationEvents.id });
  return gone.length > 0;
}

/** Whether the application was ever moved to this stage with the candidate told, or about to be. */
export async function hasStageEvent(
  tx: DbOrTx,
  applicationId: number,
  stage: ApplicationStage,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: applicationEvents.id })
    .from(applicationEvents)
    .where(
      and(eq(applicationEvents.applicationId, applicationId), eq(applicationEvents.stage, stage)),
    )
    .limit(1);
  return row !== undefined;
}

/** What the team wrote with a decline, newest last. Call only after the company check: this takes no company id. */
export async function loadDeclineNotes(applicationId: number) {
  return getDb()
    .select({
      id: applicationEvents.id,
      text: sql<string>`${applicationEvents.note}`,
      at: applicationEvents.occurredAt,
    })
    .from(applicationEvents)
    .where(
      and(eq(applicationEvents.applicationId, applicationId), isNotNull(applicationEvents.note)),
    )
    .orderBy(asc(applicationEvents.id))
    .limit(20);
}

/** Whom to tell about a stage move that was held for a moment. Null when it was taken back. */
export async function loadHeldNotice(eventId: number) {
  const [row] = await getDb()
    .select({
      candidateUserId: applications.candidateUserId,
      pitchId: applications.pitchId,
      note: applicationEvents.note,
    })
    .from(applicationEvents)
    .innerJoin(applications, eq(applications.id, applicationEvents.applicationId))
    .where(eq(applicationEvents.id, eventId))
    .limit(1);
  return row ?? null;
}

/** Stage moves of one application the candidate was told about since a moment. */
export async function countStageEventsSince(
  tx: DbOrTx,
  applicationId: number,
  since: Date,
): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(applicationEvents)
    .where(
      and(
        eq(applicationEvents.applicationId, applicationId),
        eq(applicationEvents.kind, 'stage_changed'),
        gt(applicationEvents.occurredAt, since),
      ),
    );
  return row?.n ?? 0;
}

export async function insertNote(
  tx: DbOrTx,
  values: { applicationId: number; authorUserId: number; body: string },
  now: Date,
): Promise<number> {
  const [row] = await tx
    .insert(applicationNotes)
    .values({ ...values, createdAt: now, updatedAt: now })
    .returning({ id: applicationNotes.id });
  if (!row) throw new Error('Note row was not created.');
  return row.id;
}

/** Only the author's own note, and only on this application. False: there is none. */
export async function updateOwnNote(
  tx: DbOrTx,
  note: { id: number; applicationId: number; authorUserId: number },
  change: { body: string } | { deletedAt: Date },
  now: Date,
): Promise<boolean> {
  const rows = await tx
    .update(applicationNotes)
    .set({ ...change, updatedAt: now })
    .where(
      and(
        eq(applicationNotes.id, note.id),
        eq(applicationNotes.applicationId, note.applicationId),
        eq(applicationNotes.authorUserId, note.authorUserId),
        isNull(applicationNotes.deletedAt),
      ),
    )
    .returning({ id: applicationNotes.id });
  return rows.length > 0;
}

export async function countNotesSince(tx: DbOrTx, userId: number, since: Date): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(applicationNotes)
    .where(and(eq(applicationNotes.authorUserId, userId), gt(applicationNotes.createdAt, since)));
  return row?.n ?? 0;
}

/**
 * One page of a list that was read newest first, one row more than is shown: turned round to
 * read oldest first, with whether there is more before it.
 */
function page<T>(newestFirst: T[], size: number): { rows: T[]; hasOlder: boolean } {
  return { rows: newestFirst.slice(0, size).reverse(), hasOlder: newestFirst.length > size };
}

/** The newest notes of one application, or those before one of them, oldest first. Call only after the company check: this takes no company id. */
export async function loadNotes(applicationId: number, before?: number) {
  const newest = await getDb()
    .select({
      id: applicationNotes.id,
      authorUserId: applicationNotes.authorUserId,
      authorName: users.displayName,
      body: applicationNotes.body,
      createdAt: applicationNotes.createdAt,
      isChanged: sql<boolean>`${applicationNotes.updatedAt} > ${applicationNotes.createdAt}`,
    })
    .from(applicationNotes)
    .innerJoin(users, eq(users.id, applicationNotes.authorUserId))
    .where(
      and(
        eq(applicationNotes.applicationId, applicationId),
        isNull(applicationNotes.deletedAt),
        before ? lt(applicationNotes.id, before) : undefined,
      ),
    )
    .orderBy(desc(applicationNotes.id))
    .limit(NOTES_SHOWN + 1);
  return page(newest, NOTES_SHOWN);
}

// --- message threads (both sides) --------------------------------------------

/** The newest messages of one thread, or those before one of them, oldest first. Call only after the caller's right to the application is checked. */
export async function loadMessages(applicationId: number, before?: number) {
  const newest = await getDb()
    .select({
      id: applicationMessages.id,
      side: applicationMessages.senderSide,
      // A hiring user's own display name. A candidate's name comes from the application.
      hiringSenderName: sql<string | null>`CASE WHEN ${applicationMessages.senderSide} = 'hiring'
        THEN ${users.displayName} END`,
      body: applicationMessages.body,
      sentAt: applicationMessages.createdAt,
      seenAt: applicationMessages.seenAt,
    })
    .from(applicationMessages)
    .innerJoin(users, eq(users.id, applicationMessages.senderUserId))
    .where(
      and(
        eq(applicationMessages.applicationId, applicationId),
        before ? lt(applicationMessages.id, before) : undefined,
      ),
    )
    .orderBy(desc(applicationMessages.id))
    .limit(MESSAGES_SHOWN + 1);
  return page(newest, MESSAGES_SHOWN);
}

export async function insertMessage(
  tx: DbOrTx,
  values: { applicationId: number; senderUserId: number; senderSide: MessageSide; body: string },
  now: Date,
): Promise<number> {
  const [row] = await tx
    .insert(applicationMessages)
    .values({ ...values, createdAt: now, updatedAt: now })
    .returning({ id: applicationMessages.id });
  if (!row) throw new Error('Message row was not created.');
  return row.id;
}

export async function countMessagesSince(tx: DbOrTx, userId: number, since: Date): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(applicationMessages)
    .where(
      and(eq(applicationMessages.senderUserId, userId), gt(applicationMessages.createdAt, since)),
    );
  return row?.n ?? 0;
}

export async function hasMessageFrom(
  tx: DbOrTx,
  applicationId: number,
  side: MessageSide,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: applicationMessages.id })
    .from(applicationMessages)
    .where(
      and(
        eq(applicationMessages.applicationId, applicationId),
        eq(applicationMessages.senderSide, side),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Mark what the other side wrote as seen by the side now reading. */
export async function markSeen(
  tx: DbOrTx,
  applicationId: number,
  reader: MessageSide,
  now: Date,
): Promise<void> {
  await tx
    .update(applicationMessages)
    .set({ seenAt: now, updatedAt: now })
    .where(
      and(
        eq(applicationMessages.applicationId, applicationId),
        ne(applicationMessages.senderSide, reader),
        isNull(applicationMessages.seenAt),
      ),
    );
}

/** The candidate says what the team wrote needs no answer. */
export async function dismissHiringMessages(
  tx: DbOrTx,
  applicationId: number,
  now: Date,
): Promise<void> {
  await tx
    .update(applicationMessages)
    .set({ answerDismissedAt: now, updatedAt: now })
    .where(
      and(
        eq(applicationMessages.applicationId, applicationId),
        eq(applicationMessages.senderSide, 'hiring'),
        isNull(applicationMessages.answerDismissedAt),
      ),
    );
}

// --- hiring side: across every role ------------------------------------------

/** When the candidate wrote last and nobody at the company has answered. Else null. */
const UNANSWERED_AT = sql<Date | null>`(SELECT CASE WHEN m.sender_side = 'candidate'
    THEN m.created_at END FROM application_messages m
  WHERE m.application_id = "applications"."id" ORDER BY m.id DESC LIMIT 1)`.mapWith(
  applicationMessages.createdAt,
);

const ITS_INTERVIEWS = sql.raw(`FROM interviews i
  WHERE i.application_id = "applications"."id" AND i.company_id = "applications"."company_id"
    AND i.deleted_at IS NULL`);
const interviewState = (now: Date) => sql<ApplicationState['interview']>`(SELECT CASE
    WHEN bool_or(i.status = 'change_asked') THEN 'times_asked'
    WHEN bool_or(i.status = 'proposed') THEN 'offered'
    WHEN bool_or(i.status = 'booked' AND i.ends_at > ${now}) THEN 'booked'
    WHEN bool_or(i.status = 'booked') THEN 'past'
    ELSE 'none' END ${ITS_INTERVIEWS})`;
/** The interview the candidate asked to have at another time. */
const askedForTimes = (column: 'updated_at' | 'change_note') =>
  sql`(SELECT i.${sql.raw(column)} ${ITS_INTERVIEWS} AND i.status = 'change_asked'
    ORDER BY i.id DESC LIMIT 1)`;

/** The offer that stands, else the newest. A declined one is settled once the team writes back. */
const itsOffer = (what: SQL) => sql`(SELECT ${what} FROM offers o
  WHERE o.application_id = "applications"."id" AND o.company_id = "applications"."company_id"
    AND o.deleted_at IS NULL
  ORDER BY o.status IN ('open', 'accepted') DESC, o.id DESC LIMIT 1)`;
const OFFER_STATE = sql<ApplicationState['offer']>`coalesce(${itsOffer(sql`CASE
    WHEN o.status IN ('open', 'accepted') THEN o.status
    WHEN o.status = 'declined' AND EXISTS (SELECT 1 FROM application_messages m
      WHERE m.application_id = o.application_id AND m.sender_side = 'hiring'
        AND m.created_at > o.answered_at) THEN 'settled'
    WHEN o.status = 'declined' THEN 'declined'
    ELSE 'none' END`)}, 'none')`;

/** What the rule in `next-move.ts` looks at. */
const stateColumns = (now: Date) => ({
  stage: applications.stage,
  isUnanswered: sql<boolean>`${UNANSWERED_AT} IS NOT NULL`,
  interview: interviewState(now),
  offer: OFFER_STATE,
});

/**
 * Whether the rule finds something for the company to do. The rule is asked about every state
 * there can be, and the database only compares: so a count, an order and a screen always agree.
 */
const isIn = (states: ApplicationState[], now: Date) =>
  sql<boolean>`(concat_ws(':', "applications"."stage", ${interviewState(now)}, ${OFFER_STATE},
    CASE WHEN ${UNANSWERED_AT} IS NULL THEN 'false' ELSE 'true' END)
    = ANY(${sql.param(states.map(stateKey))}::text[]))`;
const WAITING = ALL_STATES.filter((state) => needsOf(state).length > 0);

const UNREAD_FROM_CANDIDATE = sql<number>`(SELECT count(*)::int FROM application_messages m
  WHERE m.application_id = "applications"."id" AND m.sender_side = 'candidate'
    AND m.seen_at IS NULL)`;

/** Full years of work as of this month, from what `workedOf` read. */
const yearsWorked = (now: Date) => {
  const read = applications.workedReadOn;
  return sql<number | null>`((${applications.workedMonths} + CASE WHEN ${applications.isWorking}
    THEN greatest(0, ${now.getUTCFullYear() * 12 + now.getUTCMonth()}::int
      - (extract(year FROM ${read}) * 12 + extract(month FROM ${read}) - 1)::int) ELSE 0 END) / 12)`;
};

/** Read the resumes that came before the database kept their years. Once for each. */
export async function readWorkedOf(companyId: number, now: Date): Promise<void> {
  const AT_ONCE = 200;
  for (;;) {
    const rows = await getDb()
      .select({ id: applications.id, resume: applications.resumeBody })
      .from(applications)
      .where(and(eq(applications.companyId, companyId), isNull(applications.workedReadOn)))
      .orderBy(asc(applications.id))
      .limit(AT_ONCE);
    if (rows.length === 0) return;
    const read = rows.map(({ id, resume }) => ({ id, ...workedOf(resume, now) }));
    await getDb().execute(sql`UPDATE applications a
      SET worked_months = r."workedMonths", is_working = r."isWorking",
        worked_read_on = r."workedReadOn"
      FROM jsonb_to_recordset(${JSON.stringify(read)}::jsonb)
        AS r(id int, "workedMonths" int, "isWorking" boolean, "workedReadOn" date)
      WHERE a.id = r.id`);
    if (rows.length < AT_ONCE) return;
  }
}

export interface ApplicantFilter {
  roleId?: number;
  stage?: ApplicationStage;
  isWaiting?: boolean;
  narrowing?: Narrowing;
  /** What the role asks. An answer to any other question finds everybody. */
  questions?: Asked[];
  now: Date;
}

/** Answered this question so. */
function hasAnswered({ id, kind, options }: Asked, value: string): SQL {
  const isIt =
    kind === 'number'
      ? sql`CASE WHEN x.answer ~ '^[0-9]+([.][0-9]+)?$' THEN x.answer::numeric >= ${
          /^\d+$/.test(value) ? value : '0'
        }::numeric ELSE false END`
      : sql`x.answer = ${kind === 'choice' ? (options[Number(value)] ?? '') : value}`;
  return sql`EXISTS (SELECT 1 FROM application_answers x
    WHERE x.application_id = "applications"."id" AND x.role_question_id = ${id} AND ${isIt})`;
}

/** Whoever fits. Nobody while the company is on hold or not reviewed yet. */
function applicantsThat(
  companyId: number,
  { roleId, stage, isWaiting, narrowing = NOT_NARROWED, questions, now }: ApplicantFilter,
) {
  const { words, minYears, cities, maxNotice, answer } = narrowing;
  const question = answer && questions?.find(({ id }) => id === answer.questionId);
  return and(
    eq(applications.companyId, companyId),
    COMPANY_IS_REVIEWED,
    roleId ? eq(applications.roleId, roleId) : undefined,
    stage ? eq(applications.stage, stage) : undefined,
    isWaiting ? isIn(WAITING, now) : undefined,
    minYears === null ? undefined : sql`${yearsWorked(now)} >= ${minYears}`,
    cities.length === 0 ? undefined : inArray(sql`lower(${applications.sharedCity})`, cities),
    maxNotice === null ? undefined : lte(applications.sharedNoticeDays, maxNotice),
    question ? hasAnswered(question, answer.value) : undefined,
    // Each word has to begin a word somewhere in what they sent.
    ...words
      .split(' ')
      .filter(Boolean)
      .map((word) =>
        or(
          ...[
            applications.candidateName,
            applications.caseStudyTitle,
            applications.emailSubject,
            applications.resumeBody,
          ].map((column) => hasWordStartingInText(column, word)),
        ),
      ),
  );
}

/** Whoever needs something first, unless another order is chosen. Then the newest first. */
const applicantOrder = (sort: ApplicantSort, now: Date) => [
  ...(sort === 'waiting' ? [desc(isIn(WAITING, now))] : []),
  ...(sort === 'years' ? [sql`${yearsWorked(now)} DESC NULLS LAST`] : []),
  desc(applications.createdAt),
  desc(applications.id),
];

/**
 * People who applied to a company, one page of those who fit. Of the resume the lines under each
 * job are left out: the list needs what they do, where and since when.
 */
export async function loadApplicants(
  companyId: number,
  filter: ApplicantFilter & { limit: number; offset?: number },
) {
  return getDb()
    .select({
      applicationId: applications.id,
      candidateName: applications.candidateName,
      roleId: applications.roleId,
      roleTitle: roles.title,
      ...stateColumns(filter.now),
      stageChangedAt: applications.stageChangedAt,
      source: applications.source,
      receivedAt: applications.createdAt,
      emailSubject: applications.emailSubject,
      caseStudyTitle: applications.caseStudyTitle,
      resumeOutline: RESUME_OUTLINE,
      shared: SHARED,
      unansweredAt: UNANSWERED_AT,
      timesAskedAt: sql<Date | null>`${askedForTimes('updated_at')}`.mapWith(interviews.updatedAt),
      timesAskedNote: sql<string | null>`${askedForTimes('change_note')}`,
      interviewEndedAt: sql<Date | null>`(SELECT max(i.ends_at) ${ITS_INTERVIEWS}
        AND i.status = 'booked')`.mapWith(interviews.endsAt),
      offerAnsweredAt: sql<Date | null>`${itsOffer(sql`o.answered_at`)}`.mapWith(offers.answeredAt),
    })
    .from(applications)
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(applicantsThat(companyId, filter))
    .orderBy(...applicantOrder(filter.narrowing?.sort ?? 'waiting', filter.now))
    .limit(filter.limit)
    .offset(filter.offset ?? 0);
}

/** How many fit, by stage. */
export async function countApplicants(companyId: number, filter: ApplicantFilter) {
  return getDb()
    .select({ stage: applications.stage, count: sql<number>`count(*)::int` })
    .from(applications)
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(applicantsThat(companyId, filter))
    .groupBy(applications.stage);
}

/** What the filters can offer, over everybody who applied to the role, or to any. */
export async function loadApplicantChoices(
  companyId: number,
  { roleId, now }: { roleId?: number; now: Date },
): Promise<{ people: Alike[]; answers: AnswerCount[] }> {
  const where = applicantsThat(companyId, { roleId, now });
  const [people, answers] = await Promise.all([
    getDb()
      .select({
        years: yearsWorked(now),
        city: applications.sharedCity,
        noticeDays: applications.sharedNoticeDays,
        count: sql<number>`count(*)::int`,
      })
      .from(applications)
      .innerJoin(companies, eq(companies.id, applications.companyId))
      .where(where)
      .groupBy(sql`1`, sql`2`, sql`3`),
    // Answers belong to one role's questions, so they are compared only inside one role.
    roleId
      ? getDb()
          .select({
            questionId: applicationAnswers.roleQuestionId,
            answer: applicationAnswers.answer,
            count: sql<number>`count(*)::int`,
          })
          .from(applications)
          .innerJoin(companies, eq(companies.id, applications.companyId))
          .innerJoin(applicationAnswers, eq(applicationAnswers.applicationId, applications.id))
          .where(where)
          .groupBy(sql`1`, sql`2`)
      : [],
  ]);
  return { people, answers };
}

/**
 * Applicants with every word in their name or somewhere in the resume they sent, those found by
 * name alone first. A match in the resume is only a guess: the caller reads which words count.
 */
export async function findApplicantsByWords(companyId: number, words: string[], limit: number) {
  const byName = and(...words.map((word) => hasWordStarting(applications.candidateName, word)));
  return getDb()
    .select({
      applicationId: applications.id,
      name: applications.candidateName,
      roleTitle: roles.title,
      resumeOutline: RESUME_OUTLINE,
    })
    .from(applications)
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(
      and(
        eq(applications.companyId, companyId),
        COMPANY_IS_REVIEWED,
        ...words.map((word) =>
          or(
            hasWordStarting(applications.candidateName, word),
            hasWordStarting(applications.resumeBody, word),
          ),
        ),
      ),
    )
    .orderBy(desc(sql`(${byName})`), desc(applications.createdAt), desc(applications.id))
    .limit(limit);
}

/** Every thread of a company with at least one message, the ones with something unread first. */
export async function loadCompanyThreads(companyId: number, limit: number) {
  return getDb()
    .select({
      applicationId: applications.id,
      candidateName: applications.candidateName,
      roleTitle: roles.title,
      stage: applications.stage,
      lastSide: applicationMessages.senderSide,
      lastBody: sql<string>`left(${applicationMessages.body}, 200)`,
      lastAt: applicationMessages.createdAt,
      unread: UNREAD_FROM_CANDIDATE,
      needsAnswer: sql<boolean>`(${UNANSWERED_AT}) IS NOT NULL`,
    })
    .from(applicationMessages)
    .innerJoin(applications, eq(applications.id, applicationMessages.applicationId))
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(
      and(
        eq(applications.companyId, companyId),
        COMPANY_IS_REVIEWED,
        // The newest message of its thread.
        sql`${applicationMessages.id} = (SELECT max(m.id) FROM application_messages m
          WHERE m.application_id = "applications"."id")`,
      ),
    )
    .orderBy(
      desc(sql`${UNREAD_FROM_CANDIDATE} > 0`),
      desc(applicationMessages.createdAt),
      desc(applicationMessages.id),
    )
    .limit(limit);
}

/** For the badges: applicants waiting for a decision, and threads with something unread. */
export async function countWaiting(
  companyId: number,
  now: Date,
): Promise<{ applicants: number; messages: number }> {
  const [row] = await getDb()
    .select({
      applicants: sql<number>`(count(*) FILTER (WHERE ${isIn(WAITING, now)}))::int`,
      messages: sql<number>`(count(*) FILTER (WHERE ${UNREAD_FROM_CANDIDATE} > 0))::int`,
    })
    .from(applications)
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(and(eq(applications.companyId, companyId), COMPANY_IS_REVIEWED));
  return row ?? { applicants: 0, messages: 0 };
}

// --- candidate side: their own applications, never notes ----------------------

const ownColumns = {
  applicationId: applications.id,
  pitchId: applications.pitchId,
  roleTitle: roles.title,
  companyId: applications.companyId,
  companyName: companies.name,
  source: applications.source,
  receivedAt: applications.createdAt,
  candidateName: applications.candidateName,
  repliesOpenedAt: applications.repliesOpenedAt,
  stageSeenEventId: applications.stageSeenEventId,
  shared: SHARED,
  isOnHold: sql<boolean>`${companies.heldAt} IS NOT NULL`,
};

export async function loadOwnApplications(
  userId: number,
  filter: { pitchId?: number; applicationId?: number } = {},
) {
  return getDb()
    .select(ownColumns)
    .from(applications)
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(
      and(
        eq(applications.candidateUserId, userId),
        filter.pitchId ? eq(applications.pitchId, filter.pitchId) : undefined,
        filter.applicationId ? eq(applications.id, filter.applicationId) : undefined,
      ),
    )
    .orderBy(desc(applications.createdAt), desc(applications.id))
    .limit(500);
}

/** What one of the caller's own applications was sent with, as the hiring team has it. */
export async function loadOwnSentContent(userId: number, applicationId: number) {
  const [row] = await getDb()
    .select({
      candidateName: applications.candidateName,
      subject: applications.emailSubject,
      body: applications.emailBody,
      caseStudyTitle: applications.caseStudyTitle,
      caseStudyBody: applications.caseStudyBody,
      resumeBody: applications.resumeBody,
      voiceIntroId: applications.voiceIntroId,
      shared: SHARED,
    })
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.candidateUserId, userId)))
    .limit(1);
  return row ?? null;
}

/** What the caller ticked to share the last time. Null: they have never been asked. */
export async function loadLastShared(userId: number) {
  const [row] = await getDb()
    .select(SHARED)
    .from(applications)
    .where(eq(applications.candidateUserId, userId))
    .orderBy(desc(applications.createdAt), desc(applications.id))
    .limit(1);
  return row ?? null;
}

/** Row lock for a change the candidate makes in one of their own applications' threads. */
export async function lockOwnApplication(tx: DbOrTx, userId: number, applicationId: number) {
  const [row] = await tx
    .select({
      id: applications.id,
      companyId: applications.companyId,
      repliesOpenedAt: applications.repliesOpenedAt,
    })
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.candidateUserId, userId)))
    .limit(1)
    .for('update');
  return row ?? null;
}

/**
 * The candidate was shown the events up to this one. Never back, and never past what there
 * is, so a stage still to come stays news. `updated_at` is left alone: it says when the
 * application changed, not when somebody looked.
 */
export async function markEventsSeen(
  tx: DbOrTx,
  applicationId: number,
  eventId: number,
): Promise<void> {
  await tx
    .update(applications)
    .set({
      stageSeenEventId: sql`GREATEST(${applications.stageSeenEventId}, (
        SELECT max(e.id) FROM application_events e
        WHERE e.application_id = ${applicationId} AND e.id <= ${eventId}))`,
    })
    .where(eq(applications.id, applicationId));
}

/** The events the candidate is shown for their own applications, oldest first. */
export async function loadOwnEvents(userId: number, applicationIds: number[]) {
  if (applicationIds.length === 0) return [];
  return getDb()
    .select({
      applicationId: applicationEvents.applicationId,
      id: applicationEvents.id,
      kind: applicationEvents.kind,
      stage: applicationEvents.stage,
      note: applicationEvents.note,
      occurredAt: applicationEvents.occurredAt,
    })
    .from(applicationEvents)
    .innerJoin(applications, eq(applications.id, applicationEvents.applicationId))
    .where(
      and(
        eq(applications.candidateUserId, userId),
        // A move the team can still take back is not shown yet.
        sql`${applicationEvents.occurredAt} <= now()`,
        sql`${applicationEvents.applicationId} IN (${sql.join(
          applicationIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      ),
    )
    .orderBy(asc(applicationEvents.id))
    .limit(5000);
}

export async function loadOwnMessageCounts(userId: number) {
  return getDb()
    .select({
      applicationId: applications.id,
      total: sql<number>`count(*)::int`,
      unread: sql<number>`(count(*) FILTER (WHERE ${applicationMessages.senderSide} = 'hiring'
        AND ${applicationMessages.seenAt} IS NULL))::int`,
      lastAt: sql<Date>`max(${applicationMessages.createdAt})`,
      lastSide: sql<
        'hiring' | 'candidate'
      >`(array_agg(${applicationMessages.senderSide} ORDER BY ${applicationMessages.id} DESC))[1]`,
      // Enough for one line of a list.
      lastBody: sql<string>`left((array_agg(${applicationMessages.body} ORDER BY ${applicationMessages.id} DESC))[1], 160)`,
      // The team wrote last, and the candidate has neither answered nor said it needs none.
      isTheirTurn: sql<boolean>`(array_agg(${applicationMessages.senderSide} = 'hiring'
        AND ${applicationMessages.answerDismissedAt} IS NULL ORDER BY ${applicationMessages.id} DESC))[1]`,
    })
    .from(applicationMessages)
    .innerJoin(applications, eq(applications.id, applicationMessages.applicationId))
    .where(eq(applications.candidateUserId, userId))
    .groupBy(applications.id);
}

/** Where a notice to one of our own users goes. Used only to send the notice. */
export async function loadNoticeAddress(userId: number): Promise<string | null> {
  const [row] = await getDb()
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row?.email ?? null;
}
