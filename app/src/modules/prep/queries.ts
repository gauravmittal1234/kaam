import { and, count, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { companyKey } from '@/lib/company-name';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies } from '@/lib/db/schema';
import { COMPANY_IS_REVIEWED } from '@/modules/companies';
import { companyBriefs, interviewPrepRuns, interviewPreps } from './schema';

/**
 * All database access for interview preparation. Reads that serve a person take their user id
 * and return nothing for anyone else's pack. Reads by pack id alone are for background jobs.
 */

export type BriefRow = typeof companyBriefs.$inferSelect;
export type PrepRow = typeof interviewPreps.$inferSelect;

export function inTransaction<T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> {
  return getDb().transaction(work);
}

/** Serialise work on one thing until the transaction ends. */
export async function lockKey(tx: DbOrTx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/**
 * The website of the one company on Rolish that goes by this name, so that somebody who types
 * only the name shares the research of somebody who knew the website. Only companies Rolish has
 * reviewed count: anyone can add another. Null when there is none, or more than one.
 */
export async function knownWebsite(name: string): Promise<string | null> {
  const key = companyKey(name);
  if (key === null) return null;
  const rows = await getDb()
    .select({ name: companies.name, domain: companies.websiteDomain })
    .from(companies)
    .where(and(COMPANY_IS_REVIEWED, isNotNull(companies.websiteDomain)));
  const domains = new Set(
    rows.filter((row) => companyKey(row.name) === key).map((row) => row.domain),
  );
  return domains.size === 1 ? ([...domains][0] ?? null) : null;
}

// --- briefs ----------------------------------------------------------------------

/** The company's newest brief that is recent enough and did not fail. */
export async function loadUsableBrief(
  tx: DbOrTx,
  companyKey: string,
  after: { whole: Date; partial: Date },
): Promise<BriefRow | null> {
  const [row] = await tx
    .select()
    .from(companyBriefs)
    .where(
      and(
        eq(companyBriefs.companyKey, companyKey),
        inArray(companyBriefs.status, ['queued', 'running', 'ready']),
        or(
          and(eq(companyBriefs.isPartial, false), gt(companyBriefs.createdAt, after.whole)),
          gt(companyBriefs.createdAt, after.partial),
        ),
      ),
    )
    .orderBy(desc(companyBriefs.createdAt), desc(companyBriefs.id))
    .limit(1);
  return row ?? null;
}

/** One that failed used little or nothing, and must not stop others from being looked up. */
export async function countBriefsSince(tx: DbOrTx, after: Date): Promise<number> {
  const [row] = await tx
    .select({ total: count() })
    .from(companyBriefs)
    .where(and(gt(companyBriefs.createdAt, after), ne(companyBriefs.status, 'failed')));
  return row?.total ?? 0;
}

export async function insertBrief(
  tx: DbOrTx,
  values: Pick<BriefRow, 'companyKey' | 'companyName' | 'websiteDomain' | 'createdAt'>,
): Promise<number> {
  const [row] = await tx.insert(companyBriefs).values(values).returning({ id: companyBriefs.id });
  return (row as { id: number }).id;
}

export async function loadBrief(id: number, tx: DbOrTx = getDb()): Promise<BriefRow | null> {
  const [row] = await tx.select().from(companyBriefs).where(eq(companyBriefs.id, id)).limit(1);
  return row ?? null;
}

export async function updateBrief(
  tx: DbOrTx,
  id: number,
  values: Partial<Pick<BriefRow, 'status' | 'content' | 'sources' | 'researchedAt' | 'isPartial'>>,
): Promise<void> {
  await tx
    .update(companyBriefs)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(companyBriefs.id, id));
}

// --- packs -----------------------------------------------------------------------

export async function countRunsSince(tx: DbOrTx, userId: number, after: Date): Promise<number> {
  const [row] = await tx
    .select({ total: count() })
    .from(interviewPrepRuns)
    .where(and(eq(interviewPrepRuns.userId, userId), gt(interviewPrepRuns.createdAt, after)));
  return row?.total ?? 0;
}

export async function insertRun(
  tx: DbOrTx,
  values: { userId: number; prepId: number; createdAt: Date },
): Promise<void> {
  await tx.insert(interviewPrepRuns).values(values);
}

export async function insertPrep(
  tx: DbOrTx,
  values: Omit<typeof interviewPreps.$inferInsert, 'id'>,
): Promise<number> {
  const [row] = await tx.insert(interviewPreps).values(values).returning({ id: interviewPreps.id });
  return (row as { id: number }).id;
}

const isOwn = (userId: number) =>
  and(eq(interviewPreps.userId, userId), isNull(interviewPreps.deletedAt));

export async function findPrepFor(
  userId: number,
  target: { roleId: number } | { interviewId: number },
  tx: DbOrTx = getDb(),
): Promise<PrepRow | null> {
  const [row] = await tx
    .select()
    .from(interviewPreps)
    .where(
      and(
        isOwn(userId),
        'roleId' in target
          ? eq(interviewPreps.roleId, target.roleId)
          : eq(interviewPreps.interviewId, target.interviewId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function loadOwnPrep(
  userId: number,
  id: number,
  tx: DbOrTx = getDb(),
): Promise<PrepRow | null> {
  const [row] = await tx
    .select()
    .from(interviewPreps)
    .where(and(isOwn(userId), eq(interviewPreps.id, id)))
    .limit(1);
  return row ?? null;
}

export async function loadPrepById(id: number, tx: DbOrTx = getDb()): Promise<PrepRow | null> {
  const [row] = await tx
    .select()
    .from(interviewPreps)
    .where(and(eq(interviewPreps.id, id), isNull(interviewPreps.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function listOwnPreps(userId: number): Promise<PrepRow[]> {
  return getDb()
    .select()
    .from(interviewPreps)
    .where(isOwn(userId))
    .orderBy(desc(interviewPreps.createdAt), desc(interviewPreps.id))
    .limit(100);
}

/** The company on Rolish each pack is about, where its role or its interview names one. */
export async function loadPrepCompanies(
  userId: number,
  preps: Pick<PrepRow, 'id'>[],
): Promise<Map<number, number>> {
  if (preps.length === 0) return new Map();
  const { rows } = await getDb().execute<{ prep_id: number; company_id: number }>(sql`
    SELECT p.id AS prep_id, COALESCE(r.company_id, i.company_id) AS company_id
    FROM interview_preps p
    LEFT JOIN roles r ON r.id = p.role_id
    LEFT JOIN interviews i ON i.id = p.interview_id AND i.candidate_user_id = p.user_id
    WHERE p.user_id = ${userId} AND COALESCE(r.company_id, i.company_id) IS NOT NULL
      AND p.id IN (${sql.join(
        preps.map((prep) => sql`${prep.id}`),
        sql`, `,
      )})`);
  return new Map(rows.map((row) => [row.prep_id, row.company_id]));
}

/** The next time this person meets this company about this role, for the packs given. */
export async function loadStartTimes(
  userId: number,
  preps: Pick<PrepRow, 'id' | 'roleId' | 'interviewId'>[],
  now: Date,
): Promise<Map<number, Date>> {
  if (preps.length === 0) return new Map();
  const { rows } = await getDb().execute<{ prep_id: number; starts_at: string }>(sql`
    SELECT p.id AS prep_id, MIN(i.starts_at) AS starts_at
    FROM interview_preps p
    JOIN interviews i ON i.candidate_user_id = p.user_id
      AND i.deleted_at IS NULL AND i.status = 'booked' AND i.starts_at > ${now.toISOString()}::timestamptz
      AND (i.id = p.interview_id
        OR i.pitch_id IN (SELECT id FROM pitches WHERE user_id = p.user_id AND role_id = p.role_id))
    WHERE p.user_id = ${userId} AND p.id IN (${sql.join(
      preps.map((prep) => sql`${prep.id}`),
      sql`, `,
    )})
    GROUP BY p.id`);
  return new Map(rows.map((row) => [row.prep_id, new Date(row.starts_at)]));
}

/** The role of the pitch an interview belongs to, if any. The caller has checked whose it is. */
export async function roleOfInterview(userId: number, interviewId: number): Promise<number | null> {
  const { rows } = await getDb().execute<{ role_id: number }>(sql`
    SELECT p.role_id FROM interviews i
    JOIN pitches p ON p.id = i.pitch_id AND p.user_id = i.candidate_user_id AND p.deleted_at IS NULL
    WHERE i.id = ${interviewId} AND i.candidate_user_id = ${userId}`);
  return rows[0]?.role_id ?? null;
}

export async function roleOfPitch(userId: number, pitchId: number): Promise<number | null> {
  const { rows } = await getDb().execute<{ role_id: number }>(sql`
    SELECT role_id FROM pitches
    WHERE id = ${pitchId} AND user_id = ${userId} AND deleted_at IS NULL`);
  return rows[0]?.role_id ?? null;
}

export async function updatePrep(
  tx: DbOrTx,
  id: number,
  values: Partial<
    Pick<
      PrepRow,
      | 'status'
      | 'failure'
      | 'briefId'
      | 'content'
      | 'contentBriefId'
      | 'writtenAt'
      | 'jobText'
      | 'aboutInterview'
      | 'deletedAt'
    >
  >,
): Promise<void> {
  await tx
    .update(interviewPreps)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(interviewPreps.id, id));
}

export async function isAnybodyWaiting(briefId: number): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: interviewPreps.id })
    .from(interviewPreps)
    .where(
      and(
        eq(interviewPreps.briefId, briefId),
        eq(interviewPreps.status, 'researching'),
        isNull(interviewPreps.deletedAt),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Move the packs waiting for a brief on. Returns their ids. */
export async function moveWaiting(
  tx: DbOrTx,
  briefId: number,
  to: { status: 'writing' } | { status: 'failed'; failure: string },
): Promise<number[]> {
  const rows = await tx
    .update(interviewPreps)
    .set({ ...to, updatedAt: new Date() })
    .where(
      and(
        eq(interviewPreps.briefId, briefId),
        eq(interviewPreps.status, 'researching'),
        isNull(interviewPreps.deletedAt),
      ),
    )
    .returning({ id: interviewPreps.id });
  return rows.map((row) => row.id);
}
