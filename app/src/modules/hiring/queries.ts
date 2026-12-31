import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, like, ne, or, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies, sessions, users } from '@/lib/db/schema';
import { COMPANY_IS_REVIEWED, OWN_TEAM_SOURCE } from '@/modules/companies';
import { mailboxOf } from './domains';
import {
  heldCompanies,
  hiringProfiles,
  removedCompanyPeople,
  workEmailCodes,
  type HeldCompanyStatus,
} from './schema';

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
  /** By the one rule in `@/modules/companies`. False while the company is on hold. */
  isReviewed: boolean;
  isOnHold: boolean;
  isDeclined: boolean;
}

const companyIdentity = {
  id: companies.id,
  name: companies.name,
  domain: sql<string | null>`coalesce(${companies.emailDomain}, ${companies.websiteDomain})`,
  reviewedAt: companies.reviewedAt,
  isReviewed: COMPANY_IS_REVIEWED,
  isOnHold: sql<boolean>`${companies.heldAt} IS NOT NULL`,
  isDeclined: sql<boolean>`${companies.holdReason} IS NOT DISTINCT FROM 'declined'`,
};

/** Not a company one candidate named for themselves: that is no company's account here. */
const SHARED = eq(companies.isPrivate, false);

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

/** Built on each use: the tables may still be loading when this file is read. */
const websiteCounts = () => sql`(${companies.createdByUserId} IS NULL
  OR ${companies.websiteDomain} = ${companies.emailDomain} OR ${COMPANY_IS_REVIEWED})`;

/**
 * The company whose stored domain is one of `domains` (a mail domain and its parents,
 * most specific first). Its email domain and its website's both count, the email domain
 * first; `domain` in the answer is the one that matched. A website that its team typed and nobody
 * at Rolish has looked at does not count: it would let one company keep another's people out.
 */
export async function findCompanyByDomains(
  domains: string[],
  tx: DbOrTx = getDb(),
): Promise<CompanyIdentity | null> {
  if (domains.length === 0) return null;
  const rows = await tx
    .select({
      ...companyIdentity,
      emailDomain: companies.emailDomain,
      websiteDomain: sql<
        string | null
      >`CASE WHEN ${websiteCounts()} THEN ${companies.websiteDomain} END`,
    })
    .from(companies)
    .where(
      and(
        isNull(companies.deletedAt),
        SHARED,
        or(
          inArray(companies.emailDomain, domains),
          and(inArray(companies.websiteDomain, domains), websiteCounts()),
        ),
      ),
    )
    .orderBy(asc(companies.id))
    .limit(50);
  const [best] = rows
    .flatMap(({ emailDomain, websiteDomain, ...row }) =>
      [emailDomain, websiteDomain].flatMap((domain, index) =>
        domain && domains.includes(domain)
          ? [{ ...row, domain, rank: domains.indexOf(domain) * 2 + index }]
          : [],
      ),
    )
    .sort((a, b) => a.rank - b.rank || a.id - b.id);
  if (!best) return null;
  const { rank: _rank, ...company } = best;
  return company;
}

/** Every company's name, to see whether a new one is already taken. */
export async function loadCompanyNames(tx: DbOrTx): Promise<{ id: number; name: string }[]> {
  return tx
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(and(isNull(companies.deletedAt), SHARED))
    .orderBy(asc(companies.id));
}

export async function insertCompany(
  tx: DbOrTx,
  values: {
    name: string;
    emailDomain: string;
    createdByUserId: number;
    reviewedAt?: Date | null;
  },
): Promise<CompanyIdentity> {
  const reviewedAt = values.reviewedAt ?? null;
  const [row] = await tx
    .insert(companies)
    .values({ ...values, reviewedAt })
    .returning({ id: companies.id, name: companies.name });
  if (!row) throw new Error('Company row was not created.');
  return {
    ...row,
    domain: values.emailDomain,
    reviewedAt,
    isReviewed: reviewedAt !== null,
    isOnHold: false,
    isDeclined: false,
  };
}

export async function lockCompany(tx: DbOrTx, id: number) {
  const [row] = await tx
    .select({
      name: companies.name,
      emailDomain: companies.emailDomain,
      websiteDomain: companies.websiteDomain,
      createdByUserId: companies.createdByUserId,
      reviewedAt: companies.reviewedAt,
      heldAt: companies.heldAt,
    })
    .from(companies)
    .where(and(eq(companies.id, id), isNull(companies.deletedAt), SHARED))
    .limit(1)
    .for('update');
  return row ?? null;
}

export async function setCompanyReviewedAt(
  tx: DbOrTx,
  id: number,
  reviewedAt: Date | null,
): Promise<void> {
  await tx.update(companies).set({ reviewedAt, updatedAt: new Date() }).where(eq(companies.id, id));
}

/** A new name or website. Whether that needs a new review is the caller's to decide. */
export async function setCompanyIdentity(
  tx: DbOrTx,
  id: number,
  values: { name: string; websiteDomain: string | null },
): Promise<void> {
  await tx
    .update(companies)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(companies.id, id));
  await tx.execute(sql`DELETE FROM company_fact_sources
    WHERE company_id = ${id} AND field = 'website_domain'`);
  if (values.websiteDomain === null) return;
  await tx.execute(sql`INSERT INTO company_fact_sources (company_id, field, source_text)
    VALUES (${id}, 'website_domain', ${OWN_TEAM_SOURCE})`);
}

/** Back among those that wait, and staff are told of it as of a new one. */
export async function askForReviewAgain(tx: DbOrTx, id: number): Promise<void> {
  await setCompanyReviewedAt(tx, id, null);
  await tx.execute(sql`DELETE FROM staff_alerts WHERE queue = 'companies' AND item_id = ${id}`);
}

/** Give a company its email domain. False when it already has one: that is never replaced. */
export async function setCompanyEmailDomain(
  tx: DbOrTx,
  id: number,
  emailDomain: string,
  now: Date,
): Promise<boolean> {
  const rows = await tx
    .update(companies)
    .set({ emailDomain, updatedAt: now })
    .where(and(eq(companies.id, id), isNull(companies.emailDomain), isNull(companies.deletedAt)))
    .returning({ id: companies.id });
  return rows.length > 0;
}

/** Companies hiring users added that nobody has reviewed, oldest first. One on hold is listed apart. */
export async function loadUnreviewedCompanies() {
  return getDb()
    .select({
      id: companies.id,
      name: companies.name,
      emailDomain: companies.emailDomain,
      websiteDomain: companies.websiteDomain,
      createdAt: companies.createdAt,
      // What was approved before its team changed it. Null and false for a new company.
      wasName: sql<string | null>`(SELECT f.name FROM company_former_names f
        WHERE f.company_id = "companies"."id" ORDER BY f.id DESC LIMIT 1)`,
      wasWebsite: sql<string | null>`(SELECT f.website_domain FROM company_former_names f
        WHERE f.company_id = "companies"."id" ORDER BY f.id DESC LIMIT 1)`,
      isSecondReview: sql<boolean>`EXISTS (SELECT 1 FROM company_former_names f
        WHERE f.company_id = "companies"."id")`,
      verifiedPeople: sql<number>`(SELECT count(*)::int FROM users u
        WHERE u.company_id = "companies"."id" AND u.is_work_email_verified
          AND u.deleted_at IS NULL)`,
      openRoles: sql<number>`(SELECT count(*)::int FROM roles r
        WHERE r.company_id = "companies"."id" AND r.closed_at IS NULL AND r.owner_user_id IS NULL)`,
    })
    .from(companies)
    .where(
      and(
        isNull(companies.deletedAt),
        isNull(companies.heldAt),
        SHARED,
        sql`NOT ${COMPANY_IS_REVIEWED}`,
      ),
    )
    .orderBy(asc(companies.id))
    .limit(500);
}

/** Every stored company domain, for the report on ones the rule would refuse. */
export async function loadStoredDomains() {
  return getDb()
    .select({
      id: companies.id,
      name: companies.name,
      emailDomain: companies.emailDomain,
      websiteDomain: companies.websiteDomain,
    })
    .from(companies)
    .where(and(isNull(companies.deletedAt), SHARED))
    .orderBy(asc(companies.id));
}

// --- companies held for their name ---------------------------------------------

export async function insertHeldCompany(
  tx: DbOrTx,
  values: { userId: number; name: string; emailDomain: string; matchedCompanyId: number },
  now: Date,
): Promise<void> {
  await tx
    .insert(heldCompanies)
    .values({ ...values, createdAt: now, updatedAt: now })
    .onConflictDoNothing();
}

export async function loadHeldCompanies() {
  return getDb()
    .select({
      id: heldCompanies.id,
      name: heldCompanies.name,
      emailDomain: heldCompanies.emailDomain,
      matchedCompanyId: companies.id,
      matchedCompanyName: companies.name,
      matchedCompanyDomain: companyIdentity.domain,
      createdAt: heldCompanies.createdAt,
    })
    .from(heldCompanies)
    .innerJoin(companies, eq(companies.id, heldCompanies.matchedCompanyId))
    .where(eq(heldCompanies.status, 'waiting'))
    .orderBy(asc(heldCompanies.id))
    .limit(500);
}

/** The newest company this person asked for that was held, whatever became of it. */
export async function loadOwnHeldCompany(userId: number) {
  const [row] = await getDb()
    .select({
      name: heldCompanies.name,
      domain: heldCompanies.emailDomain,
      status: heldCompanies.status,
    })
    .from(heldCompanies)
    .where(eq(heldCompanies.userId, userId))
    .orderBy(desc(heldCompanies.id))
    .limit(1);
  return row ?? null;
}

export async function lockWaitingHeldCompany(tx: DbOrTx, id: number) {
  const [row] = await tx
    .select()
    .from(heldCompanies)
    .where(and(eq(heldCompanies.id, id), eq(heldCompanies.status, 'waiting')))
    .limit(1)
    .for('update');
  return row ?? null;
}

/** Settle every waiting request for this domain: who asked first makes no difference. */
export async function settleHeldCompanies(
  tx: DbOrTx,
  emailDomain: string,
  status: Exclude<HeldCompanyStatus, 'waiting'>,
  now: Date,
): Promise<void> {
  await tx
    .update(heldCompanies)
    .set({ status, resolvedAt: now, updatedAt: now })
    .where(and(eq(heldCompanies.emailDomain, emailDomain), eq(heldCompanies.status, 'waiting')));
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

/** The company a person acted for when they closed their account. */
export async function loadCompanyOfClosedUser(tx: DbOrTx, userId: number): Promise<number | null> {
  const [row] = await tx
    .select({ companyId: users.companyId })
    .from(users)
    .where(and(eq(users.id, userId), isNotNull(users.deletedAt)))
    .limit(1);
  return row?.companyId ?? null;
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
  values: {
    jobTitle?: string;
    workEmail?: string | null;
    workEmailVerifiedAt?: Date | null;
    workEmailRecheckedAt?: Date | null;
  },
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
      workEmailRecheckedAt: hiringProfiles.workEmailRecheckedAt,
    })
    .from(hiringProfiles)
    .where(eq(hiringProfiles.userId, userId))
    .limit(1);
  return row ?? null;
}

/** Whether another account has this mailbox, whatever stands after a plus. */
export async function isWorkEmailTaken(
  tx: DbOrTx,
  email: string,
  exceptUserId: number,
): Promise<boolean> {
  const [row] = await tx
    .select({ userId: hiringProfiles.userId })
    .from(hiringProfiles)
    .where(
      and(
        sql`regexp_replace(${hiringProfiles.workEmail}, '^([^+@]+)[+][^@]*@', '\\1@') = ${mailboxOf(email)}`,
        ne(hiringProfiles.userId, exceptUserId),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Verified hiring users whose work email was last checked before `before`. */
export async function loadLapsedUsers(
  before: Date,
): Promise<{ userId: number; companyId: number }[]> {
  const rows = await getDb()
    .select({ userId: users.id, companyId: users.companyId })
    .from(users)
    .innerJoin(hiringProfiles, eq(hiringProfiles.userId, users.id))
    .where(
      and(
        eq(users.kind, 'hiring'),
        eq(users.isWorkEmailVerified, true),
        isNull(users.deletedAt),
        sql`coalesce(${hiringProfiles.workEmailRecheckedAt}, ${hiringProfiles.workEmailVerifiedAt}) < ${before}`,
      ),
    )
    .orderBy(asc(users.id))
    .limit(500);
  return rows.flatMap((row) => (row.companyId ? [{ ...row, companyId: row.companyId }] : []));
}

/** Verified hiring users of one company: name, title, and what they posted. No address. */
export async function loadTeam(companyId: number) {
  return getDb()
    .select({
      userId: users.id,
      name: users.displayName,
      jobTitle: hiringProfiles.jobTitle,
      checkedAt: hiringProfiles.workEmailVerifiedAt,
      openRoles: sql<number>`(SELECT count(*)::int FROM posted_roles p JOIN roles r ON r.id = p.role_id
        WHERE p.posted_by_user_id = "users"."id" AND p.company_id = ${companyId}
          AND r.closed_at IS NULL)`,
      roleTitles: sql<string[]>`(SELECT coalesce(array_agg(t.title), '{}') FROM (
        SELECT r.title FROM posted_roles p JOIN roles r ON r.id = p.role_id
        WHERE p.posted_by_user_id = "users"."id" AND p.company_id = ${companyId}
          AND r.closed_at IS NULL ORDER BY r.id DESC LIMIT 2) t)`,
      cardsIn: sql<number>`(SELECT count(*)::int FROM application_scorecards s
        JOIN applications a ON a.id = s.application_id
        WHERE s.author_user_id = "users"."id" AND a.company_id = ${companyId}
          AND s.submitted_at IS NOT NULL)`,
      invitesOut: sql<number>`(SELECT count(*)::int FROM people_invitations i
        WHERE i.invited_by_user_id = "users"."id" AND i.company_id = ${companyId}
          AND i.status <> 'withdrawn')`,
    })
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

// --- people staff stopped from acting for a company ----------------------------

/** For staff: who acts for a company now. */
export async function loadVerifiedPeople(companyId: number) {
  return getDb()
    .select({
      userId: users.id,
      name: users.displayName,
      jobTitle: hiringProfiles.jobTitle,
      workEmail: hiringProfiles.workEmail,
      verifiedAt: hiringProfiles.workEmailVerifiedAt,
    })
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

export async function loadRemovedPeople(companyId: number) {
  return getDb()
    .select({
      userId: removedCompanyPeople.userId,
      name: users.displayName,
      removedAt: removedCompanyPeople.createdAt,
      by: removedCompanyPeople.removedBy,
    })
    .from(removedCompanyPeople)
    .innerJoin(users, eq(users.id, removedCompanyPeople.userId))
    .where(
      and(eq(removedCompanyPeople.companyId, companyId), isNull(removedCompanyPeople.liftedAt)),
    )
    .orderBy(asc(removedCompanyPeople.id))
    .limit(500);
}

export async function insertRemovedPerson(
  tx: DbOrTx,
  values: { companyId: number; userId: number; workEmailHash: string | null; removedBy: string },
  now: Date,
): Promise<void> {
  await tx
    .insert(removedCompanyPeople)
    .values({ ...values, createdAt: now, updatedAt: now })
    .onConflictDoNothing();
}

/** False when this person was not removed from the company. */
export async function liftRemovedPerson(
  tx: DbOrTx,
  who: { companyId: number; userId: number },
  now: Date,
  /** Only when it was one of these who did it: how `removed_by` begins. */
  by = '',
): Promise<boolean> {
  const rows = await tx
    .update(removedCompanyPeople)
    .set({ liftedAt: now, updatedAt: now })
    .where(
      and(
        eq(removedCompanyPeople.companyId, who.companyId),
        eq(removedCompanyPeople.userId, who.userId),
        isNull(removedCompanyPeople.liftedAt),
        like(removedCompanyPeople.removedBy, `${by}%`),
      ),
    )
    .returning({ id: removedCompanyPeople.id });
  return rows.length > 0;
}

/** Was this person, or this mailbox under any account, removed from the company? */
export async function isRemovedFrom(
  tx: DbOrTx,
  who: { companyId: number; userId: number; workEmailHash: string },
): Promise<boolean> {
  const [row] = await tx
    .select({ id: removedCompanyPeople.id })
    .from(removedCompanyPeople)
    .where(
      and(
        eq(removedCompanyPeople.companyId, who.companyId),
        isNull(removedCompanyPeople.liftedAt),
        or(
          eq(removedCompanyPeople.userId, who.userId),
          eq(removedCompanyPeople.workEmailHash, who.workEmailHash),
        ),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Blocks of the company still in force, with every address their person used here. */
export async function loadBlockedAddresses(
  tx: DbOrTx,
  companyId: number,
): Promise<{ hash: string; emails: string[] }[]> {
  const { rows } = await tx.execute<{ hash: string; emails: string[] }>(sql`
    SELECT r.work_email_hash AS hash, array(
      SELECT c.email FROM work_email_codes c WHERE c.user_id = r.user_id
      UNION SELECT u.email FROM users u WHERE u.id = r.user_id) AS emails
    FROM removed_company_people r
    WHERE r.company_id = ${companyId} AND r.lifted_at IS NULL AND r.work_email_hash IS NOT NULL`);
  return rows;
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
  > & { now: Date; consumedAt?: Date },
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

/**
 * The code this person was sent and can still type in. That includes one made dead because
 * its address is taken, which is used up at the moment it is made: the person who asked must
 * see the same either way, or the screen would tell them who is on Rolish.
 */
/** The newest live sign-in of a person. A session is only ever made by typing the emailed code. */
export async function loadLatestSignIn(userId: number, now: Date, tx: DbOrTx = getDb()) {
  const [row] = await tx
    .select({ email: users.email, at: sessions.createdAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(desc(sessions.createdAt))
    .limit(1);
  return row ?? null;
}

export async function loadPendingCode(userId: number, now: Date) {
  const [row] = await getDb()
    .select({
      email: workEmailCodes.email,
      expiresAt: workEmailCodes.expiresAt,
      consumedAt: workEmailCodes.consumedAt,
      createdAt: workEmailCodes.createdAt,
    })
    .from(workEmailCodes)
    .where(eq(workEmailCodes.userId, userId))
    .orderBy(desc(workEmailCodes.id))
    .limit(1);
  if (!row || row.expiresAt <= now) return null;
  const isWaiting = row.consumedAt === null || row.consumedAt.getTime() === row.createdAt.getTime();
  return isWaiting ? { email: row.email, expiresAt: row.expiresAt } : null;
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

/** Blank old addresses in codes asked for by candidates. See `forgetCandidateWorkEmails`. */
export async function blankCandidateCodes(before: Date): Promise<void> {
  await getDb().execute(sql`
    UPDATE work_email_codes c SET email = 'removed-' || c.id || '@removed.invalid', updated_at = now()
    FROM users u
    WHERE u.id = c.user_id AND u.kind = 'candidate' AND c.created_at < ${before.toISOString()}
      AND c.email NOT LIKE '%@removed.invalid'`);
}

export async function loadWorkEmailsOf(companyIds: number[]): Promise<string[]> {
  const rows = await getDb()
    .select({ email: hiringProfiles.workEmail })
    .from(hiringProfiles)
    .innerJoin(users, eq(users.id, hiringProfiles.userId))
    .where(
      and(
        inArray(users.companyId, companyIds),
        eq(users.isWorkEmailVerified, true),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(users.id))
    .limit(5000);
  return rows.flatMap((row) => (row.email ? [row.email] : []));
}
