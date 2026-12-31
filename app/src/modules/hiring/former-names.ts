import { sql } from 'drizzle-orm';
import { isSameCompanyName } from '@/lib/company-name';
import { getDb, type DbOrTx } from '@/lib/db';

/**
 * What a company was when Rolish approved it, before its own team changed its name or website.
 * Staff compare the two in the second review; an applicant reads the name they applied to.
 */

const SHOWN_DAYS = 90;

export async function keepFormerName(
  tx: DbOrTx,
  companyId: number,
  was: { name: string; websiteDomain: string | null },
  now: Date,
): Promise<void> {
  await tx.execute(sql`INSERT INTO company_former_names
      (company_id, name, website_domain, replaced_at)
    VALUES (${companyId}, ${was.name}, ${was.websiteDomain}, ${now.toISOString()})`);
}

/** What the last review approved, when the company was changed since. Null: never changed. */
export async function loadLastApproved(
  companyId: number,
): Promise<{ name: string; website: string | null } | null> {
  const { rows } = await getDb().execute<{ name: string; website: string | null }>(sql`
    SELECT name, website_domain AS website FROM company_former_names
    WHERE company_id = ${companyId} ORDER BY id DESC LIMIT 1`);
  return rows[0] ?? null;
}

/** The other names it had in the last 90 days, the newest first. Usually none. */
export async function formerNames(companyId: number, now = new Date()): Promise<string[]> {
  const since = new Date(now.getTime() - SHOWN_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { rows } = await getDb().execute<{ name: string; current: string }>(sql`
    SELECT f.name, c.name AS current FROM company_former_names f
    INNER JOIN companies c ON c.id = f.company_id
    WHERE f.company_id = ${companyId} AND f.replaced_at > ${since} ORDER BY f.id DESC`);
  const names: string[] = [];
  for (const { name, current } of rows)
    if (![current, ...names].some((other) => isSameCompanyName(other, name))) names.push(name);
  return names;
}

/** ", formerly Harbourline", to stand after its name. Empty when there is nothing to say. */
export async function formerlyText(companyId: number): Promise<string> {
  const names = await formerNames(companyId);
  return names.length > 0 ? `, formerly ${names.join(' and ')}` : '';
}
