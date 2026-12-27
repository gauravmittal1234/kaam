import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies } from '@/lib/db/schema';

/**
 * What Rolish thinks of a company, decided in one place.
 *
 * Reviewed: a company from the curated list or a public job board, or one a hiring user
 * added that a person at Rolish has approved. A hold overrides all of that: while staff have
 * a company on hold it counts as not reviewed everywhere.
 */

/** The one rule for "reviewed", for a query that calls the companies table `alias`. */
export const companyIsReviewedSql = (alias: string): string =>
  `(${alias}.held_at IS NULL AND (${alias}.created_by_user_id IS NULL OR ${alias}.reviewed_at IS NOT NULL))`;

/** The same rule for a query on `companies` itself. */
export const COMPANY_IS_REVIEWED = sql<boolean>`${sql.raw(companyIsReviewedSql('"companies"'))}`;

export interface CompanyStanding {
  /** The domain its people's work emails sit under. */
  domain: string | null;
  isReviewed: boolean;
  /** Put on hold by staff. Never tell the company or a candidate why. */
  isOnHold: boolean;
  /** On hold for good: staff said no to it when it waited for review. */
  isDeclined: boolean;
}

export const standingColumns = {
  id: companies.id,
  domain: sql<string | null>`coalesce(${companies.emailDomain}, ${companies.websiteDomain})`,
  isReviewed: COMPANY_IS_REVIEWED,
  isOnHold: sql<boolean>`${companies.heldAt} IS NOT NULL`,
  isDeclined: sql<boolean>`${companies.holdReason} IS NOT DISTINCT FROM 'declined'`,
};

/** For lists: the standing of each of these companies. A removed one is left out. */
export async function loadCompanyStandings(ids: number[]): Promise<Map<number, CompanyStanding>> {
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select(standingColumns)
    .from(companies)
    .where(and(inArray(companies.id, [...new Set(ids)]), isNull(companies.deletedAt)));
  return new Map(rows.map(({ id, ...standing }) => [id, standing]));
}

/** Null for a company that does not exist or was removed. */
export async function loadCompanyStanding(id: number): Promise<CompanyStanding | null> {
  return (await loadCompanyStandings([id])).get(id) ?? null;
}

/**
 * The standing inside a change. A hold that starts now waits until the change has ended, so
 * what was allowed here is still allowed when it is saved. Take it after the person's row and
 * before the application's or message's, or alone.
 */
export async function lockCompanyStanding(tx: DbOrTx, id: number): Promise<CompanyStanding | null> {
  const [row] = await tx
    .select(standingColumns)
    .from(companies)
    .where(and(eq(companies.id, id), isNull(companies.deletedAt)))
    .limit(1)
    .for('share');
  if (!row) return null;
  const { id: _id, ...standing } = row;
  return standing;
}
