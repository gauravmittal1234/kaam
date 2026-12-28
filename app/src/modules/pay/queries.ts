import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import type { Engagement } from '@/lib/engagement';
import { companyIsReviewedSql } from '@/modules/companies';
import type { PayInterval } from '@/ports/job-feed';
import { candidatePayNotes } from './schema';
import type { PayNote, PayPeriod } from './types';

/** Database access for pay research. Every note query is for one candidate's own rows. */

export interface PaidPosting {
  id: number;
  companyId: number;
  companyName: string;
  title: string;
  employmentType: string | null;
  engagement: Engagement | null;
  payMin: number | null;
  payMax: number | null;
  payInterval: PayInterval;
  /** The Indian cities it names, to tell the same job in two places from one posted twice. */
  cities: string[];
  postedAt: Date | null;
  firstSeenAt: Date;
  applyUrl: string;
  places: string[];
}

/** The most recent postings that are read and sorted through for one comparison. */
const POSTINGS_READ = 2_000;

/**
 * Open roles that state pay in rupees and are in one of these cities (or, with no city,
 * remote in India), newest first. Left out: the role itself and its copies, copies of
 * other roles, sample data, companies Rolish has not reviewed, and postings dated
 * before `since`.
 */
export async function loadPaidPostings(input: {
  exceptRoleId: number;
  cities: string[];
  since: Date;
}): Promise<PaidPosting[]> {
  const where = input.cities.length
    ? sql`EXISTS (SELECT 1 FROM role_locations l
        WHERE l.role_id = r.id AND l.deleted_at IS NULL
          AND l.india_city IN (${sql.join(
            input.cities.map((city) => sql`${city}`),
            sql`, `,
          )}))`
    : sql`r.india_fit = 'remote_india'`;
  const { rows } = await getDb().execute<{
    id: number;
    company_id: number;
    company_name: string;
    title: string;
    employment_type: string | null;
    engagement: Engagement | null;
    pay_min: number | null;
    pay_max: number | null;
    pay_interval: PayInterval;
    posted_at: string | null;
    first_seen_at: string;
    apply_url: string;
    places: string[] | null;
    cities: string[] | null;
  }>(sql`
    SELECT r.id, r.company_id, c.name AS company_name, r.title, r.employment_type, r.engagement,
           r.pay_min, r.pay_max, r.pay_interval, r.posted_at, r.first_seen_at, r.apply_url,
           (SELECT array_agg(l.name ORDER BY l.position) FROM role_locations l
             WHERE l.role_id = r.id AND l.deleted_at IS NULL) AS places,
           (SELECT array_agg(l.india_city) FROM role_locations l
             WHERE l.role_id = r.id AND l.deleted_at IS NULL AND l.india_city IS NOT NULL) AS cities
      FROM roles r
      JOIN companies c ON c.id = r.company_id AND c.deleted_at IS NULL
       AND ${sql.raw(companyIsReviewedSql('c'))}
     WHERE r.closed_at IS NULL AND r.duplicate_of_role_id IS NULL AND r.provider <> 'manual'
       AND r.owner_user_id IS NULL
       AND r.pay_currency = 'INR' AND (r.pay_min IS NOT NULL OR r.pay_max IS NOT NULL)
       AND r.id NOT IN (SELECT ${input.exceptRoleId}::int UNION
             SELECT t.duplicate_of_role_id FROM roles t
              WHERE t.id = ${input.exceptRoleId} AND t.duplicate_of_role_id IS NOT NULL)
       AND coalesce(r.posted_at, r.first_seen_at) >= ${input.since}::timestamptz
       AND ${where}
     ORDER BY coalesce(r.posted_at, r.first_seen_at) DESC, r.id DESC
     LIMIT ${POSTINGS_READ}`);
  return rows.map((row) => ({
    id: row.id,
    companyId: row.company_id,
    companyName: row.company_name,
    title: row.title,
    employmentType: row.employment_type,
    engagement: row.engagement,
    payMin: row.pay_min,
    payMax: row.pay_max,
    payInterval: row.pay_interval,
    postedAt: row.posted_at ? new Date(row.posted_at) : null,
    firstSeenAt: new Date(row.first_seen_at),
    applyUrl: row.apply_url,
    places: row.places ?? [],
    cities: row.cities ?? [],
  }));
}

const ownNotes = (userId: number, roleId: number) =>
  and(
    eq(candidatePayNotes.userId, userId),
    eq(candidatePayNotes.roleId, roleId),
    isNull(candidatePayNotes.deletedAt),
  );

export async function loadPayNotes(userId: number, roleId: number): Promise<PayNote[]> {
  return getDb()
    .select({
      id: candidatePayNotes.id,
      lowInr: candidatePayNotes.amountMin,
      highInr: candidatePayNotes.amountMax,
      period: candidatePayNotes.period,
      source: candidatePayNotes.source,
      addedAt: candidatePayNotes.createdAt,
    })
    .from(candidatePayNotes)
    .where(ownNotes(userId, roleId))
    .orderBy(asc(candidatePayNotes.id))
    .limit(100);
}

/** One writer at a time per candidate, so the limit holds. */
export async function lockPayNotes(tx: DbOrTx, userId: number): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`pay-notes:${userId}`}, 0))`,
  );
}

export async function countPayNotes(tx: DbOrTx, userId: number, roleId: number): Promise<number> {
  return tx.$count(candidatePayNotes, ownNotes(userId, roleId));
}

export async function insertPayNote(
  tx: DbOrTx,
  values: {
    userId: number;
    roleId: number;
    amountMin: number;
    amountMax: number;
    period: PayPeriod;
    source: string;
  },
): Promise<number> {
  const [row] = await tx
    .insert(candidatePayNotes)
    .values(values)
    .returning({ id: candidatePayNotes.id });
  return (row as { id: number }).id;
}

/** False when there is no such note of theirs. */
export async function deletePayNote(userId: number, noteId: number): Promise<boolean> {
  const rows = await getDb()
    .update(candidatePayNotes)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(candidatePayNotes.id, noteId),
        eq(candidatePayNotes.userId, userId),
        isNull(candidatePayNotes.deletedAt),
      ),
    )
    .returning({ id: candidatePayNotes.id });
  return rows.length > 0;
}
