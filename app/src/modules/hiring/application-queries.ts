import { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies, roles, users } from '@/lib/db/schema';
import {
  applicationEvents,
  applicationMessages,
  applicationNotes,
  applications,
  type ApplicationSource,
  type ApplicationStage,
  type MessageSide,
} from './schema';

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
}

/** Insert once per pitch (and per candidate and role). Returns the id and whether it is new. */
export async function insertApplication(
  tx: DbOrTx,
  values: NewApplication,
  now: Date,
): Promise<{ id: number; created: boolean }> {
  const [row] = await tx
    .insert(applications)
    .values({ ...values, stageChangedAt: now, createdAt: now, updatedAt: now })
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

/** Which of these pitches already have an application. */
export async function pitchesWithApplication(pitchIds: number[]): Promise<Set<number>> {
  if (pitchIds.length === 0) return new Set();
  const rows = await getDb()
    .select({ pitchId: applications.pitchId })
    .from(applications)
    .where(inArray(applications.pitchId, pitchIds));
  return new Set(rows.map((row) => row.pitchId));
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
  hasVoiceIntro: sql<boolean>`${applications.voiceIntroId} IS NOT NULL`,
};

export async function loadCompanyApplication(companyId: number, applicationId: number) {
  const [row] = await getDb()
    .select(hiringColumns)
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
    .limit(500);
}

export async function companyOwnsRole(companyId: number, roleId: number): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.id, roleId), eq(roles.companyId, companyId)))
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

export async function insertStageEvent(
  tx: DbOrTx,
  applicationId: number,
  stage: ApplicationStage,
  now: Date,
): Promise<void> {
  await tx
    .insert(applicationEvents)
    .values({ applicationId, kind: 'stage_changed', stage, occurredAt: now });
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

export async function countNotesSince(tx: DbOrTx, userId: number, since: Date): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(applicationNotes)
    .where(and(eq(applicationNotes.authorUserId, userId), gt(applicationNotes.createdAt, since)));
  return row?.n ?? 0;
}

/** Notes of one application. Call only after the company check: this takes no company id. */
export async function loadNotes(applicationId: number) {
  return getDb()
    .select({
      id: applicationNotes.id,
      authorUserId: applicationNotes.authorUserId,
      authorName: users.displayName,
      body: applicationNotes.body,
      createdAt: applicationNotes.createdAt,
    })
    .from(applicationNotes)
    .innerJoin(users, eq(users.id, applicationNotes.authorUserId))
    .where(
      and(eq(applicationNotes.applicationId, applicationId), isNull(applicationNotes.deletedAt)),
    )
    .orderBy(asc(applicationNotes.id))
    .limit(500);
}

// --- message threads (both sides) --------------------------------------------

/** One thread, oldest first. Call only after the caller's right to the application is checked. */
export async function loadMessages(applicationId: number) {
  return getDb()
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
    .where(eq(applicationMessages.applicationId, applicationId))
    .orderBy(asc(applicationMessages.id))
    .limit(1000);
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

/** What a company should look at: new applications, and threads where the candidate wrote last. */
export async function loadAttention(companyId: number) {
  const fresh = await getDb()
    .select({
      applicationId: applications.id,
      candidateName: applications.candidateName,
      roleId: applications.roleId,
      roleTitle: roles.title,
      at: applications.createdAt,
    })
    .from(applications)
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .where(and(eq(applications.companyId, companyId), eq(applications.stage, 'new')))
    .orderBy(desc(applications.createdAt), desc(applications.id))
    .limit(50);
  const unanswered = await getDb()
    .select({
      applicationId: applications.id,
      candidateName: applications.candidateName,
      roleId: applications.roleId,
      roleTitle: roles.title,
      at: applicationMessages.createdAt,
    })
    .from(applicationMessages)
    .innerJoin(applications, eq(applications.id, applicationMessages.applicationId))
    .innerJoin(roles, eq(roles.id, applications.roleId))
    .where(
      and(
        eq(applications.companyId, companyId),
        eq(applicationMessages.senderSide, 'candidate'),
        // The newest message of its thread.
        sql`${applicationMessages.id} = (SELECT max(m.id) FROM application_messages m
          WHERE m.application_id = "applications"."id")`,
      ),
    )
    .orderBy(desc(applicationMessages.createdAt), desc(applicationMessages.id))
    .limit(50);
  return { fresh, unanswered };
}

// --- candidate side: their own applications, never notes ----------------------

const ownColumns = {
  applicationId: applications.id,
  pitchId: applications.pitchId,
  roleTitle: roles.title,
  companyName: companies.name,
  source: applications.source,
  receivedAt: applications.createdAt,
  candidateName: applications.candidateName,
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

/** Row lock for a change the candidate makes in one of their own applications' threads. */
export async function lockOwnApplication(tx: DbOrTx, userId: number, applicationId: number) {
  const [row] = await tx
    .select({ id: applications.id })
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.candidateUserId, userId)))
    .limit(1)
    .for('update');
  return row ?? null;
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
      occurredAt: applicationEvents.occurredAt,
    })
    .from(applicationEvents)
    .innerJoin(applications, eq(applications.id, applicationEvents.applicationId))
    .where(
      and(
        eq(applications.candidateUserId, userId),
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
