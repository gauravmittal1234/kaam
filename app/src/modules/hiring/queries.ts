import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies, users } from '@/lib/db/schema';
import { hiringProfiles, workEmailCodes } from './schema';

/**
 * Database access for hiring accounts and the work-email check. Applications and the
 * pipeline are in `application-queries.ts`; posted roles in `role-queries.ts`.
 */

export function inTransaction<T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> {
  return getDb().transaction(work);
}

/** One caller at a time per key, until the transaction ends. */
export async function lockKey(tx: DbOrTx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

// --- companies ---------------------------------------------------------------

export interface CompanyIdentity {
  id: number;
  name: string;
  /** The domain a work email must sit under: the email domain, else the website's. */
  domain: string | null;
  reviewedAt: Date | null;
}

const companyIdentity = {
  id: companies.id,
  name: companies.name,
  domain: sql<string | null>`coalesce(${companies.emailDomain}, ${companies.websiteDomain})`,
  reviewedAt: companies.reviewedAt,
};

export async function loadCompanyIdentity(
  id: number,
  tx: DbOrTx = getDb(),
): Promise<CompanyIdentity | null> {
  const [row] = await tx
    .select(companyIdentity)
    .from(companies)
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)))
    .limit(1);
  return row ?? null;
}

/**
 * The company whose stored domain is one of `domains` (a mail domain and its parents,
 * most specific first). A company's email domain is preferred over its website's.
 */
export async function findCompanyByDomains(
  domains: string[],
  tx: DbOrTx = getDb(),
): Promise<CompanyIdentity | null> {
  if (domains.length === 0) return null;
  const rows = await tx
    .select({
      ...companyIdentity,
      hasEmailDomain: sql<boolean>`${companies.emailDomain} IS NOT NULL`,
    })
    .from(companies)
    .where(
      and(
        isNull(companies.deletedAt),
        or(
          inArray(companies.emailDomain, domains),
          and(isNull(companies.emailDomain), inArray(companies.websiteDomain, domains)),
        ),
      ),
    )
    .orderBy(asc(companies.id))
    .limit(50);
  const rank = (row: (typeof rows)[number]) =>
    domains.indexOf(row.domain ?? '') * 2 + (row.hasEmailDomain ? 0 : 1);
  const [best] = [...rows].sort((a, b) => rank(a) - rank(b) || a.id - b.id);
  return best
    ? { id: best.id, name: best.name, domain: best.domain, reviewedAt: best.reviewedAt }
    : null;
}

export async function insertCompany(
  tx: DbOrTx,
  values: { name: string; emailDomain: string; createdByUserId: number },
): Promise<CompanyIdentity> {
  const [row] = await tx
    .insert(companies)
    .values({ ...values, reviewedAt: null })
    .returning({ id: companies.id, name: companies.name });
  if (!row) throw new Error('Company row was not created.');
  return { ...row, domain: values.emailDomain, reviewedAt: null };
}

export async function setCompanyReviewedAt(id: number, reviewedAt: Date | null): Promise<boolean> {
  const rows = await getDb()
    .update(companies)
    .set({ reviewedAt, updatedAt: new Date() })
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)))
    .returning({ id: companies.id });
  return rows.length > 0;
}

// --- people ------------------------------------------------------------------

export async function lockUser(tx: DbOrTx, userId: number) {
  const [row] = await tx
    .select({
      id: users.id,
      kind: users.kind,
      companyId: users.companyId,
      isWorkEmailVerified: users.isWorkEmailVerified,
    })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function setUserCompany(
  tx: DbOrTx,
  userId: number,
  companyId: number | null,
  now: Date,
): Promise<void> {
  await tx
    .update(users)
    .set({ companyId, isWorkEmailVerified: companyId !== null, updatedAt: now })
    .where(eq(users.id, userId));
}

export async function setUserDisplayName(tx: DbOrTx, userId: number, name: string): Promise<void> {
  await tx
    .update(users)
    .set({ displayName: name, updatedAt: new Date() })
    .where(and(eq(users.id, userId), isNull(users.deletedAt)));
}

export async function upsertHiringProfile(
  tx: DbOrTx,
  userId: number,
  values: { jobTitle?: string; workEmail?: string | null; workEmailVerifiedAt?: Date | null },
): Promise<void> {
  const now = new Date();
  await tx
    .insert(hiringProfiles)
    .values({ userId, jobTitle: values.jobTitle ?? '', ...values })
    .onConflictDoUpdate({ target: hiringProfiles.userId, set: { ...values, updatedAt: now } });
}

export async function loadHiringProfile(userId: number, tx: DbOrTx = getDb()) {
  const [row] = await tx
    .select({
      jobTitle: hiringProfiles.jobTitle,
      workEmail: hiringProfiles.workEmail,
      workEmailVerifiedAt: hiringProfiles.workEmailVerifiedAt,
    })
    .from(hiringProfiles)
    .where(eq(hiringProfiles.userId, userId))
    .limit(1);
  return row ?? null;
}

export async function isWorkEmailTaken(
  tx: DbOrTx,
  email: string,
  exceptUserId: number,
): Promise<boolean> {
  const [row] = await tx
    .select({ userId: hiringProfiles.userId })
    .from(hiringProfiles)
    .where(eq(hiringProfiles.workEmail, email))
    .limit(1);
  return row !== undefined && row.userId !== exceptUserId;
}

/** Verified hiring users of one company: name and title, nothing else. */
export async function loadTeam(companyId: number) {
  return getDb()
    .select({ userId: users.id, name: users.displayName, jobTitle: hiringProfiles.jobTitle })
    .from(users)
    .leftJoin(hiringProfiles, eq(hiringProfiles.userId, users.id))
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.kind, 'hiring'),
        eq(users.isWorkEmailVerified, true),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(users.id))
    .limit(500);
}

export async function countVerifiedUsers(companyId: number, tx: DbOrTx = getDb()): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.kind, 'hiring'),
        eq(users.isWorkEmailVerified, true),
        isNull(users.deletedAt),
      ),
    );
  return row?.n ?? 0;
}

/** Whether anyone now verified for the company had their work email checked by this moment. */
export async function hadVerifiedUserAt(companyId: number, at: Date): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: users.id })
    .from(users)
    .innerJoin(hiringProfiles, eq(hiringProfiles.userId, users.id))
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.kind, 'hiring'),
        eq(users.isWorkEmailVerified, true),
        isNull(users.deletedAt),
        sql`${hiringProfiles.workEmailVerifiedAt} <= ${at}`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

// --- work email codes --------------------------------------------------------

export type WorkEmailCodeRow = typeof workEmailCodes.$inferSelect;

export async function countCodesSince(
  tx: DbOrTx,
  by: { userId: number } | { email: string } | { ipHash: string },
  since: Date,
): Promise<number> {
  const match =
    'userId' in by
      ? eq(workEmailCodes.userId, by.userId)
      : 'email' in by
        ? eq(workEmailCodes.email, by.email)
        : eq(workEmailCodes.ipHash, by.ipHash);
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(workEmailCodes)
    .where(and(match, gt(workEmailCodes.createdAt, since)));
  return row?.n ?? 0;
}

export async function consumeLiveCodes(tx: DbOrTx, userId: number, now: Date): Promise<void> {
  await tx
    .update(workEmailCodes)
    .set({ consumedAt: now, updatedAt: now })
    .where(and(eq(workEmailCodes.userId, userId), isNull(workEmailCodes.consumedAt)));
}

export async function insertCode(
  tx: DbOrTx,
  values: Pick<
    WorkEmailCodeRow,
    'userId' | 'email' | 'companyId' | 'newCompanyName' | 'codeHash' | 'ipHash' | 'expiresAt'
  > & { now: Date },
): Promise<void> {
  const { now, ...row } = values;
  await tx.insert(workEmailCodes).values({ ...row, createdAt: now, updatedAt: now });
}

export async function lockLiveCode(tx: DbOrTx, userId: number): Promise<WorkEmailCodeRow | null> {
  const [row] = await tx
    .select()
    .from(workEmailCodes)
    .where(and(eq(workEmailCodes.userId, userId), isNull(workEmailCodes.consumedAt)))
    .orderBy(desc(workEmailCodes.createdAt), desc(workEmailCodes.id))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function loadLiveCode(userId: number, now: Date) {
  const [row] = await getDb()
    .select({ email: workEmailCodes.email, expiresAt: workEmailCodes.expiresAt })
    .from(workEmailCodes)
    .where(
      and(
        eq(workEmailCodes.userId, userId),
        isNull(workEmailCodes.consumedAt),
        gt(workEmailCodes.expiresAt, now),
      ),
    )
    .orderBy(desc(workEmailCodes.id))
    .limit(1);
  return row ?? null;
}

export async function sumFailuresSince(tx: DbOrTx, userId: number, since: Date): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`coalesce(sum(${workEmailCodes.attemptCount}), 0)::int` })
    .from(workEmailCodes)
    .where(and(eq(workEmailCodes.userId, userId), gt(workEmailCodes.createdAt, since)));
  return row?.n ?? 0;
}

export async function updateCode(
  tx: DbOrTx,
  id: number,
  values: { attemptCount?: number; consumedAt?: Date },
  now: Date,
): Promise<void> {
  await tx
    .update(workEmailCodes)
    .set({ ...values, updatedAt: now })
    .where(eq(workEmailCodes.id, id));
}
