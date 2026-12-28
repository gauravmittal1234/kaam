import { and, asc, eq, isNull, or, sql } from 'drizzle-orm';
import { companyKey } from '@/lib/company-name';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies } from '@/lib/db/schema';
import { standingColumns, type CompanyStanding } from './standing';

/**
 * The company a candidate names, when they add a job or write to one: the one on Rolish if it
 * is here, or else a row of their own that nobody else ever sees.
 */

export interface NamedCompany extends CompanyStanding {
  id: number;
  name: string;
  websiteDomain: string | null;
}

const columns = {
  name: companies.name,
  websiteDomain: companies.websiteDomain,
  ...standingColumns,
};

/**
 * The company on Rolish this is, or null. A website settles it. A name alone counts only for a
 * company Rolish has reviewed, since anyone can claim a name, or for one on hold: naming a
 * held company again, with or without another website, still leads to the hold.
 */
export async function findCompanyToWriteTo(
  named: { name: string | null; domain: string | null },
  tx: DbOrTx = getDb(),
): Promise<NamedCompany | null> {
  const shared = and(isNull(companies.deletedAt), eq(companies.isPrivate, false));
  if (named.domain) {
    const rows = await tx
      .select(columns)
      .from(companies)
      .where(
        and(
          shared,
          or(eq(companies.websiteDomain, named.domain), eq(companies.emailDomain, named.domain)),
        ),
      )
      .orderBy(asc(companies.id))
      .limit(20);
    const found = rows.find((row) => row.isOnHold) ?? rows.find((row) => row.isReviewed) ?? rows[0];
    if (found) return found;
  }
  const key = named.name ? companyKey(named.name) : null;
  if (!key) return null;
  const rows = (await tx.select(columns).from(companies).where(shared)).filter(
    (row) => companyKey(row.name) === key,
  );
  const held = rows.find((row) => row.isOnHold);
  if (held) return held;
  // Another website: another company of the same name.
  const same = rows.filter((row) => row.isReviewed && (!named.domain || !row.websiteDomain));
  return same.length === 1 ? (same[0] ?? null) : null;
}

/**
 * The candidate's own row for a company that is not on Rolish. The same website, or the same
 * name while one of the two has no website, is the same company.
 */
export async function savePrivateCompany(
  tx: DbOrTx,
  input: { ownerUserId: number; name: string; domain: string | null; now: Date },
): Promise<number> {
  const { ownerUserId, name, domain, now } = input;
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`companies:private:${ownerUserId}`}, 0))`,
  );
  const own = await tx
    .select({ id: companies.id, name: companies.name, domain: companies.websiteDomain })
    .from(companies)
    .where(
      and(
        eq(companies.isPrivate, true),
        eq(companies.createdByUserId, ownerUserId),
        isNull(companies.deletedAt),
      ),
    )
    .orderBy(asc(companies.id));
  const key = companyKey(name);
  const same =
    own.find((row) => domain !== null && row.domain === domain) ??
    own.find((row) => companyKey(row.name) === key && (row.domain === null || domain === null));
  if (same) {
    await tx
      .update(companies)
      .set({ name, websiteDomain: domain ?? same.domain, updatedAt: now })
      .where(eq(companies.id, same.id));
    return same.id;
  }
  const [row] = await tx
    .insert(companies)
    .values({ name, websiteDomain: domain, createdByUserId: ownerUserId, isPrivate: true })
    .returning({ id: companies.id });
  if (!row) throw new Error('Company row was not created.');
  return row.id;
}
