import { and, eq, isNull, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies } from '@/lib/db/schema';
import { isHeldNow } from './card';
import { isHiddenFrom, type HidingPerson, type LookingCompany } from './hidden';

/**
 * The one door to people who chose to be found. Every hiring-side read and every invitation comes
 * through here, so a rule about who is hidden is written once and cannot be forgotten in a list.
 */

export interface FoundPerson {
  userId: number;
  /** What the hiring screen calls them by. */
  key: string;
  isNoticeShown: boolean;
  turnedOnAt: Date;
}

/** Newest first. More than this many at once would need the rules worked out ahead of time. */
const READ_AT_ONCE = 5000;

export async function loadLookingCompany(
  companyId: number,
  tx: DbOrTx = getDb(),
): Promise<LookingCompany | null> {
  const [row] = await tx
    .select({
      id: companies.id,
      name: companies.name,
      emailDomain: companies.emailDomain,
      websiteDomain: companies.websiteDomain,
      // A colleague's checked address can be at a domain the company's own record does not have.
      workDomains: sql<string[]>`array(SELECT DISTINCT split_part(lower(h.work_email), '@', 2)
        FROM hiring_profiles h JOIN users u ON u.id = h.user_id
        WHERE u.company_id = "companies"."id" AND u.deleted_at IS NULL
          AND h.work_email_verified_at IS NOT NULL AND h.work_email IS NOT NULL)`,
    })
    .from(companies)
    .where(and(eq(companies.id, companyId), isNull(companies.deletedAt)))
    .limit(1);
  if (!row) return null;
  const domains = [row.emailDomain, row.websiteDomain, ...row.workDomains];
  return {
    id: row.id,
    name: row.name,
    domains: [...new Set(domains.filter((domain): domain is string => !!domain))],
  };
}

const HIDING = sql`
  u.email,
  coalesce((SELECT jsonb_agg(jsonb_build_object('company', e.company_name, 'isCurrent', e.is_current,
      'endYear', e.end_year, 'endMonth', e.end_month))
    FROM experience_entries e WHERE e.candidate_profile_id = p.id AND e.deleted_at IS NULL), '[]')
    AS jobs,
  coalesce((SELECT jsonb_agg(jsonb_build_object('companyId', b.company_id, 'name', b.name,
      'domain', b.domain))
    FROM candidate_blocked_companies b WHERE b.user_id = u.id), '[]') AS blocked`;

interface HidingRow extends Record<string, unknown> {
  email: string;
  jobs: { company: string; isCurrent: boolean; endYear: number | null; endMonth: number | null }[];
  blocked: HidingPerson['blocked'];
}
const hidingOf = (row: HidingRow, now: Date): HidingPerson => ({
  email: row.email,
  employers: row.jobs.filter((job) => isHeldNow(job, now)).map((job) => job.company),
  blocked: row.blocked,
});

/**
 * People this company may be shown, for one role. Left out: the switch is off, the account or the
 * profile is gone, they work here or blocked it, they reported it, they already answered or were
 * asked about this role, they are thinking about another invitation of this company, they are
 * already talking to it after one, or they applied to it.
 */
export async function loadFindable(
  companyId: number,
  roleId: number,
  { now, key, tx = getDb() }: { now: Date; key?: string; tx?: DbOrTx },
): Promise<FoundPerson[]> {
  const company = await loadLookingCompany(companyId, tx);
  if (!company) return [];
  const { rows } = await tx.execute<
    HidingRow & { userId: number; key: string; isNoticeShown: boolean; turnedOnAt: string }
  >(sql`
    SELECT f.user_id AS "userId", f.person_key AS key, f.is_notice_shown AS "isNoticeShown",
      f.turned_on_at AS "turnedOnAt", ${HIDING}
    FROM candidate_finding f
    JOIN users u ON u.id = f.user_id AND u.kind = 'candidate' AND u.deleted_at IS NULL
    JOIN candidate_profiles p ON p.user_id = u.id AND p.deleted_at IS NULL
    WHERE f.is_on
      ${key ? sql`AND f.person_key = ${key}::uuid` : sql``}
      AND NOT EXISTS (SELECT 1 FROM people_invitations i
        WHERE i.candidate_user_id = u.id AND i.company_id = ${companyId}
          AND (i.role_id = ${roleId} OR i.status IN ('waiting', 'accepted')
            OR i.reported_at IS NOT NULL))
      AND NOT EXISTS (SELECT 1 FROM applications a
        WHERE a.candidate_user_id = u.id AND a.company_id = ${companyId})
    ORDER BY f.turned_on_at DESC, f.id DESC
    LIMIT ${READ_AT_ONCE}`);
  return rows
    .filter((row) => !isHiddenFrom(hidingOf(row, now), company))
    .map((row) => ({
      userId: row.userId,
      key: row.key,
      isNoticeShown: row.isNoticeShown,
      turnedOnAt: new Date(row.turnedOnAt),
    }));
}

/** Did this candidate block the company, or start to work there, after an invitation was sent? */
export async function isNowHidden(
  tx: DbOrTx,
  candidateUserId: number,
  companyId: number,
  now: Date,
): Promise<boolean> {
  const company = await loadLookingCompany(companyId, tx);
  const { rows } = await tx.execute<HidingRow>(sql`
    SELECT ${HIDING} FROM users u
    LEFT JOIN candidate_profiles p ON p.user_id = u.id AND p.deleted_at IS NULL
    WHERE u.id = ${candidateUserId} AND u.deleted_at IS NULL`);
  const [row] = rows;
  return !company || !row || isHiddenFrom(hidingOf(row, now), company);
}
