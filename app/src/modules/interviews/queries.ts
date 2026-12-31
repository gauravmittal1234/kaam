import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { applications, companies, pitches, roles, users } from '@/lib/db/schema';
import { CLOSED_STAGES, COMPANY_MAY_ACT } from '@/modules/hiring';
import { interviews, interviewSlots } from './schema';
import type { InterviewOutcome, OwnInterview, TeamInterview } from './types';

/**
 * Database access for interviews. A read for the hiring side is always for one company
 * and only for interviews arranged on Rolish; a read for a candidate is always for them.
 */

export type InterviewRow = typeof interviews.$inferSelect;

export const inTransaction = <T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> =>
  getDb().transaction(work);

export async function lockKey(tx: DbOrTx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/** The application an interview belongs to, if this side may touch it. Read before the application is locked. */
export async function loadApplicationIdOf(
  interviewId: number,
  side: { companyId: number } | { candidateUserId: number },
): Promise<number | null> {
  const [row] = await getDb()
    .select({ applicationId: interviews.applicationId })
    .from(interviews)
    .where(
      and(
        eq(interviews.id, interviewId),
        eq(interviews.source, 'rolish'),
        'companyId' in side
          ? eq(interviews.companyId, side.companyId)
          : eq(interviews.candidateUserId, side.candidateUserId),
      ),
    )
    .limit(1);
  return row?.applicationId ?? null;
}

/** One interview of an application the caller has locked. */
export async function lockInterview(
  tx: DbOrTx,
  applicationId: number,
  interviewId: number,
): Promise<InterviewRow | null> {
  const [row] = await tx
    .select()
    .from(interviews)
    .where(and(eq(interviews.id, interviewId), eq(interviews.applicationId, applicationId)))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function countForApplication(tx: DbOrTx, applicationId: number) {
  const [row] = await tx
    .select({
      total: sql<number>`count(*)::int`,
      open: sql<number>`(count(*) FILTER (WHERE ${interviews.status} IN ('proposed', 'change_asked')))::int`,
    })
    .from(interviews)
    .where(eq(interviews.applicationId, applicationId));
  return row ?? { total: 0, open: 0 };
}

export async function countOutside(tx: DbOrTx, userId: number): Promise<number> {
  return tx.$count(
    interviews,
    and(
      eq(interviews.candidateUserId, userId),
      eq(interviews.source, 'outside'),
      isNull(interviews.deletedAt),
    ),
  );
}

export async function insertInterview(
  tx: DbOrTx,
  values: typeof interviews.$inferInsert,
): Promise<number> {
  const [row] = await tx.insert(interviews).values(values).returning({ id: interviews.id });
  return (row as { id: number }).id;
}

export async function updateInterview(
  tx: DbOrTx,
  id: number,
  patch: Partial<typeof interviews.$inferInsert>,
  now: Date,
): Promise<void> {
  await tx
    .update(interviews)
    .set({ ...patch, updatedAt: now })
    .where(eq(interviews.id, id));
}

/** The application one they typed in belongs to now. Null: none, or it is not there. */
export async function loadOutsidePitchId(
  tx: DbOrTx,
  userId: number,
  id: number,
): Promise<number | null> {
  const [row] = await tx
    .select({ pitchId: interviews.pitchId })
    .from(interviews)
    .where(
      and(
        eq(interviews.id, id),
        eq(interviews.candidateUserId, userId),
        eq(interviews.source, 'outside'),
      ),
    );
  return row?.pitchId ?? null;
}

/** A change to the candidate's own record of an outside interview. False when it is not theirs. */
export async function updateOutside(
  tx: DbOrTx,
  userId: number,
  id: number,
  patch: Partial<typeof interviews.$inferInsert>,
  now: Date,
): Promise<boolean> {
  const rows = await tx
    .update(interviews)
    // A calendar takes a changed file only when its sequence is higher.
    .set({ ...patch, sequence: sql`least(${interviews.sequence} + 1, 32767)`, updatedAt: now })
    .where(
      and(
        eq(interviews.id, id),
        eq(interviews.candidateUserId, userId),
        eq(interviews.source, 'outside'),
        isNull(interviews.deletedAt),
      ),
    )
    .returning({ id: interviews.id });
  return rows.length > 0;
}

export async function insertSlots(
  tx: DbOrTx,
  interviewId: number,
  round: number,
  times: { startsAt: Date; mayOverlap: boolean }[],
): Promise<void> {
  await tx.insert(interviewSlots).values(times.map((time) => ({ interviewId, round, ...time })));
}

export async function loadSlot(
  tx: DbOrTx,
  interviewId: number,
  round: number,
  slotId: number,
): Promise<{ startsAt: Date; mayOverlap: boolean } | null> {
  const [row] = await tx
    .select({ startsAt: interviewSlots.startsAt, mayOverlap: interviewSlots.mayOverlap })
    .from(interviewSlots)
    .where(
      and(
        eq(interviewSlots.id, slotId),
        eq(interviewSlots.interviewId, interviewId),
        eq(interviewSlots.round, round),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** What they say of one of their own that is over. Null when there is none such. */
export async function saveOutcome(
  userId: number,
  id: number,
  outcome: InterviewOutcome,
  now: Date,
): Promise<{ pitchId: number | null } | null> {
  const [row] = await getDb()
    .update(interviews)
    .set({ outcome, outcomeAt: now, updatedAt: now })
    .where(
      and(
        eq(interviews.id, id),
        eq(interviews.candidateUserId, userId),
        eq(interviews.status, 'booked'),
        isNull(interviews.deletedAt),
        lte(interviews.endsAt, now),
      ),
    )
    .returning({ pitchId: interviews.pitchId });
  return row ?? null;
}

/** The names on one of the candidate's own pitches. Null for anyone else's. */
export async function loadOwnPitch(tx: DbOrTx, userId: number, pitchId: number) {
  const [row] = await tx
    .select({ companyName: companies.name, roleTitle: roles.title })
    .from(pitches)
    .innerJoin(companies, eq(companies.id, pitches.companyId))
    .innerJoin(roles, eq(roles.id, pitches.roleId))
    .where(and(eq(pitches.id, pitchId), eq(pitches.userId, userId), isNull(pitches.deletedAt)))
    .limit(1);
  return row ?? null;
}

// --- reads ---------------------------------------------------------------------

const LISTED = 200;

async function withSlots<T extends InterviewRow>(rows: T[], now: Date) {
  const open = rows.filter((row) => row.status === 'proposed').map((row) => row.id);
  const slots = open.length
    ? await getDb()
        .select({
          id: interviewSlots.id,
          interviewId: interviewSlots.interviewId,
          startsAt: interviewSlots.startsAt,
        })
        .from(interviewSlots)
        .innerJoin(
          interviews,
          and(
            eq(interviews.id, interviewSlots.interviewId),
            eq(interviews.round, interviewSlots.round),
          ),
        )
        .where(inArray(interviewSlots.interviewId, open))
        .orderBy(asc(interviewSlots.startsAt))
    : [];
  return rows.map((row) => ({
    id: row.id,
    source: row.source,
    status: row.status,
    applicationId: row.applicationId,
    companyName: row.companyName,
    roleTitle: row.roleTitle,
    format: row.format,
    place: row.place,
    attendees: row.attendees,
    note: row.note,
    durationMinutes: row.durationMinutes,
    slots: slots
      .filter((slot) => slot.interviewId === row.id)
      .map(({ id, startsAt }) => ({ id, startsAt, isPast: startsAt <= now })),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    changeNote: row.changeNote,
    cancelledBy: row.cancelledBy,
    hasStarted: row.startsAt !== null && row.startsAt <= now,
    canBeRecorded:
      row.status === 'booked' &&
      row.startsAt !== null &&
      row.endsAt !== null &&
      row.startsAt.getTime() - now.getTime() < 86_400_000 &&
      row.endsAt > now,
    givenUp:
      row.givenUpStartsAt && row.givenUpEndsAt
        ? { startsAt: row.givenUpStartsAt, endsAt: row.givenUpEndsAt }
        : null,
  }));
}

/** Not booked first (they need an answer), then by time, newest first. */
const ORDER = [
  sql`${interviews.startsAt} IS NOT NULL`,
  desc(interviews.startsAt),
  desc(interviews.id),
];

export async function loadOwn(
  userId: number,
  now: Date,
  filter: { pitchId?: number } = {},
): Promise<OwnInterview[]> {
  const rows = await getDb()
    .select({ interview: interviews, mayAct: COMPANY_MAY_ACT })
    .from(interviews)
    .leftJoin(companies, eq(companies.id, interviews.companyId))
    .where(
      and(
        eq(interviews.candidateUserId, userId),
        isNull(interviews.deletedAt),
        filter.pitchId ? eq(interviews.pitchId, filter.pitchId) : undefined,
      ),
    )
    .orderBy(...ORDER)
    .limit(LISTED);
  const shown = await withSlots(
    rows.map((row) => row.interview),
    now,
  );
  return shown.map((each, index) => {
    const { interview, mayAct } = rows[index]!;
    const own = {
      ...each,
      companyId: interview.companyId,
      pitchId: interview.pitchId,
      isOnHold: !mayAct,
      outcome: interview.outcome,
      outcomeAt: interview.outcomeAt,
    };
    // Any of these can hold a link, so none of them is given out while the company is on hold.
    return mayAct ? own : { ...own, place: '', attendees: '', note: '' };
  });
}

async function loadTeam(companyId: number, now: Date, where: SQL | undefined, order: SQL[]) {
  const rows = await getDb()
    .select({
      interview: interviews,
      candidateName: applications.candidateName,
      organiserName: users.displayName,
    })
    .from(interviews)
    .innerJoin(applications, eq(applications.id, interviews.applicationId))
    .leftJoin(users, eq(users.id, interviews.organiserUserId))
    .where(and(eq(interviews.companyId, companyId), eq(interviews.source, 'rolish'), where))
    .orderBy(...order)
    .limit(LISTED);
  const shown = await withSlots(
    rows.map((row) => row.interview),
    now,
  );
  return shown.map((each, index): TeamInterview => ({
    ...each,
    candidateName: rows[index]!.candidateName,
    organiserName: rows[index]!.organiserName,
  }));
}

/** The interview has no company, or its company is reviewed. */
const companyMayAct = () =>
  sql`(${interviews.companyId} IS NULL OR EXISTS (SELECT 1 FROM ${companies}
    WHERE ${companies.id} = ${interviews.companyId} AND ${COMPANY_MAY_ACT}))`;

export const loadForApplication = (companyId: number, applicationId: number, now: Date) =>
  loadTeam(
    companyId,
    now,
    and(eq(interviews.applicationId, applicationId), companyMayAct()),
    ORDER,
  );

export const loadUpcomingForCompany = (companyId: number, now: Date) =>
  loadTeam(
    companyId,
    now,
    and(eq(interviews.status, 'booked'), gt(interviews.endsAt, now), companyMayAct()),
    [asc(interviews.startsAt)],
  );

/** The same, with the ones that wait for a time: whoever asked for others, and whoever has not answered. */
export const loadPlannedForCompany = (companyId: number, now: Date) =>
  loadTeam(
    companyId,
    now,
    and(
      or(
        inArray(interviews.status, ['proposed', 'change_asked']),
        and(eq(interviews.status, 'booked'), gt(interviews.endsAt, now)),
      ),
      companyMayAct(),
    ),
    [asc(interviews.startsAt), asc(interviews.updatedAt)],
  );

/** Everything a company has booked or on offer that is still to come, soonest first. */
export async function loadBusy(db: DbOrTx, companyId: number, now: Date) {
  const about = {
    interviewId: interviews.id,
    applicationId: interviews.applicationId,
    candidateName: applications.candidateName,
    roleTitle: interviews.roleTitle,
    organiserUserId: interviews.organiserUserId,
    organiserName: users.displayName,
  };
  const ofCompany = and(
    eq(interviews.companyId, companyId),
    eq(interviews.source, 'rolish'),
    companyMayAct(),
  );
  const booked = await db
    .select({ ...about, startsAt: interviews.startsAt, endsAt: interviews.endsAt })
    .from(interviews)
    .innerJoin(applications, eq(applications.id, interviews.applicationId))
    .leftJoin(users, eq(users.id, interviews.organiserUserId))
    .where(and(ofCompany, eq(interviews.status, 'booked'), gt(interviews.endsAt, now)));
  const offered = await db
    .select({ ...about, startsAt: interviewSlots.startsAt, minutes: interviews.durationMinutes })
    .from(interviewSlots)
    .innerJoin(
      interviews,
      and(
        eq(interviews.id, interviewSlots.interviewId),
        eq(interviews.round, interviewSlots.round),
      ),
    )
    .innerJoin(applications, eq(applications.id, interviews.applicationId))
    .leftJoin(users, eq(users.id, interviews.organiserUserId))
    .where(and(ofCompany, eq(interviews.status, 'proposed'), gt(interviewSlots.startsAt, now)));
  return [
    // A booked interview always has a time: the table says so.
    ...booked.map((row) => ({
      ...row,
      kind: 'booked' as const,
      startsAt: row.startsAt as Date,
      endsAt: row.endsAt as Date,
    })),
    ...offered.map(({ minutes, ...row }) => ({
      ...row,
      kind: 'offered' as const,
      endsAt: new Date(row.startsAt.getTime() + minutes * 60_000),
    })),
  ].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** One booked, or once booked and then cancelled, interview for its calendar file. */
export async function loadForCalendar(
  interviewId: number,
  side: { companyId: number } | { candidateUserId: number },
) {
  const [row] = await getDb()
    .select({
      interview: interviews,
      candidateName: applications.candidateName,
      mayAct: COMPANY_MAY_ACT,
    })
    .from(interviews)
    .leftJoin(companies, eq(companies.id, interviews.companyId))
    .leftJoin(applications, eq(applications.id, interviews.applicationId))
    .where(
      and(
        eq(interviews.id, interviewId),
        isNull(interviews.deletedAt),
        'companyId' in side
          ? and(eq(interviews.companyId, side.companyId), eq(interviews.source, 'rolish'))
          : eq(interviews.candidateUserId, side.candidateUserId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function loadBooked(userId: number, range: { from?: Date; to?: Date }) {
  const rows = await getDb()
    .select({
      id: interviews.id,
      source: interviews.source,
      companyName: interviews.companyName,
      roleTitle: interviews.roleTitle,
      startsAt: interviews.startsAt,
      endsAt: interviews.endsAt,
      format: interviews.format,
      pitchId: interviews.pitchId,
      applicationId: interviews.applicationId,
    })
    .from(interviews)
    .where(
      and(
        eq(interviews.candidateUserId, userId),
        eq(interviews.status, 'booked'),
        isNull(interviews.deletedAt),
        range.from ? gte(interviews.startsAt, range.from) : undefined,
        range.to ? lt(interviews.startsAt, range.to) : undefined,
      ),
    )
    .orderBy(asc(interviews.startsAt), asc(interviews.id))
    .limit(LISTED);
  // A booked interview always has a time: the table says so.
  return rows.map((row) => ({
    ...row,
    startsAt: row.startsAt as Date,
    endsAt: row.endsAt as Date,
  }));
}

/**
 * Mark the interviews whose reminder is due as reminded, and return them. Two workers
 * running together cannot both get one. Booked inside the window: no reminder, because
 * the booking itself was the news. None either for a closed application or while the
 * company is on hold.
 */
export async function claimReminders(kind: 'day' | 'hour', now: Date) {
  const window = (kind === 'day' ? 24 : 1) * 3_600_000;
  const mark = kind === 'day' ? interviews.remindedDayAt : interviews.remindedHourAt;
  return getDb()
    .update(interviews)
    .set(kind === 'day' ? { remindedDayAt: now } : { remindedHourAt: now })
    .where(
      and(
        eq(interviews.status, 'booked'),
        isNull(interviews.deletedAt),
        isNull(mark),
        companyMayAct(),
        sql`NOT EXISTS (SELECT 1 FROM ${applications}
          WHERE ${applications.id} = ${interviews.applicationId}
            AND ${inArray(applications.stage, CLOSED_STAGES)})`,
        // After a long stop the day reminder is not sent in the last hour as well.
        gt(interviews.startsAt, new Date(now.getTime() + (kind === 'day' ? 3_600_000 : 0))),
        lte(interviews.startsAt, new Date(now.getTime() + window)),
        sql`${interviews.bookedAt} < ${interviews.startsAt} - make_interval(hours => ${kind === 'day' ? 24 : 1})`,
      ),
    )
    .returning({
      id: interviews.id,
      source: interviews.source,
      candidateUserId: interviews.candidateUserId,
      companyId: interviews.companyId,
      organiserUserId: interviews.organiserUserId,
      applicationId: interviews.applicationId,
      startsAt: interviews.startsAt,
      hasPlace: sql<boolean>`${interviews.place} <> ''`,
    });
}
