import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { first, sqlPool } from '@/lib/db/tx';
import { loadCompanyStanding } from '@/modules/companies';
import { getSharedRole, type HiringActor } from '@/modules/hiring';
import { looksAutomated } from '@/modules/outreach/page';
import { isCode, newCode, VISITS_COUNTED_A_DAY } from './rules';
import { roleShares } from './schema';

/**
 * A role brings job seekers. Each team member has a link of their own to a posted role, so the
 * team can see whose post brought people. The team is given numbers and never who came by what.
 */

export const sharePath = (code: string) => `/j/${code}`;

export interface ShareCount {
  /** Null: the person has left Rolish. */
  name: string | null;
  isYou: boolean;
  opened: number;
  applied: number;
}
export interface RoleShare {
  code: string;
  isShared: boolean;
  counts: ShareCount[];
}

/** The caller's link to a role of their own company, made the first time it is asked for. */
export async function getRoleShare(actor: HiringActor, roleId: number): Promise<RoleShare | null> {
  const made = first(
    await sqlPool().query<{ code: string; sharedAt: Date | null }>(
      `INSERT INTO role_shares (role_id, company_id, user_id, code)
       SELECT r.id, r.company_id, $2, $4 FROM roles r
       WHERE r.id = $1 AND r.company_id = $3 AND r.provider = 'kaam' AND r.closed_at IS NULL
       ON CONFLICT (role_id, user_id) DO UPDATE SET updated_at = now()
       RETURNING code, shared_at AS "sharedAt"`,
      [roleId, actor.userId, actor.companyId, newCode()],
    ),
  );
  if (!made) return null;
  await settleApplied(roleId);
  const { rows } = await sqlPool().query<ShareCount>(
    `SELECT CASE WHEN u.deleted_at IS NULL THEN u.display_name END AS name,
       coalesce(s.user_id = $2, false) AS "isYou",
       (SELECT count(*)::int FROM role_share_visits v WHERE v.share_id = s.id) AS opened,
       (SELECT count(*)::int FROM role_share_arrivals a
         WHERE a.share_id = s.id AND a.applied_at IS NOT NULL) AS applied
     FROM role_shares s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.role_id = $1 AND s.company_id = $3
       AND (s.user_id = $2 OR s.shared_at IS NOT NULL
         OR EXISTS (SELECT 1 FROM role_share_visits v WHERE v.share_id = s.id))
     ORDER BY applied DESC, opened DESC, s.id`,
    [roleId, actor.userId, actor.companyId],
  );
  return { code: made.code, isShared: made.sharedAt !== null, counts: rows };
}

/** They copied the link or went to LinkedIn with it. Rolish posts nothing by itself. */
export async function markRoleShared(
  actor: HiringActor,
  roleId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await getDb()
    .update(roleShares)
    .set({ sharedAt: now, updatedAt: now })
    .where(
      and(
        eq(roleShares.roleId, roleId),
        eq(roleShares.userId, actor.userId),
        eq(roleShares.companyId, actor.companyId),
        isNull(roleShares.sharedAt),
      ),
    );
}

/** The role behind a link, only while anybody may read it. Every other case is the same nothing. */
export async function openRoleShare(
  code: unknown,
): Promise<{ shareId: number; roleId: number; companyId: number } | null> {
  if (!isCode(code)) return null;
  const [share] = await getDb()
    .select({
      shareId: roleShares.id,
      roleId: roleShares.roleId,
      companyId: roleShares.companyId,
    })
    .from(roleShares)
    .where(eq(roleShares.code, code))
    .limit(1);
  return share && (await getSharedRole(share.roleId)) ? share : null;
}

/**
 * The title of a role that a link led to and that its company has closed since, so that the page
 * can lead to jobs like it. Null for a code nobody made and for a company on hold: those get no hint.
 */
export async function closedShareTitle(code: unknown): Promise<string | null> {
  if (!isCode(code)) return null;
  const found = first(
    await sqlPool().query<{ title: string; companyId: number }>(
      `SELECT r.title, r.company_id AS "companyId" FROM role_shares s
       INNER JOIN roles r ON r.id = s.role_id WHERE s.code = $1 AND r.closed_at IS NOT NULL`,
      [code],
    ),
  );
  const standing = found && (await loadCompanyStanding(found.companyId));
  return standing?.mayBeWrittenTo ? found!.title : null;
}

/** One browser opened it. Link previews are left out, as on the page of a pitch. */
export async function countShareVisit(
  shareId: number,
  { userAgent, now = new Date() }: { userAgent: string | null; now?: Date },
): Promise<boolean> {
  if (looksAutomated(userAgent)) return false;
  const { rowCount } = await sqlPool().query(
    `INSERT INTO role_share_visits (share_id, visited_at)
     SELECT $1, $2 WHERE (SELECT count(*) FROM role_share_visits
       WHERE share_id = $1 AND visited_at > $2::timestamptz - interval '1 day') < $3`,
    [shareId, now, VISITS_COUNTED_A_DAY],
  );
  return (rowCount ?? 0) > 0;
}

/** A candidate signed in with the link in hand. The first link they came by keeps them. */
export async function recordShareArrival(
  userId: number,
  code: string | undefined,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  if (!isCode(code)) return;
  await sqlPool().query(
    `INSERT INTO role_share_arrivals (share_id, role_id, candidate_user_id, arrived_at)
     SELECT s.id, s.role_id, u.id, $3 FROM role_shares s
     JOIN users u ON u.id = $1 AND u.kind = 'candidate' AND u.deleted_at IS NULL
     WHERE s.code = $2
       AND NOT EXISTS (SELECT 1 FROM applications a
         WHERE a.candidate_user_id = u.id AND a.role_id = s.role_id)
     ON CONFLICT (candidate_user_id, role_id) DO NOTHING`,
    [userId, code, now],
  );
}

/** Who among them has applied since. Safe to run again. */
export async function settleApplied(roleId: number | null = null): Promise<void> {
  await sqlPool().query(
    `UPDATE role_share_arrivals a SET applied_at = x.created_at, updated_at = now()
     FROM applications x
     WHERE x.role_id = a.role_id AND x.candidate_user_id = a.candidate_user_id
       AND a.applied_at IS NULL AND x.created_at >= a.arrived_at
       AND ($1::int IS NULL OR a.role_id = $1)`,
    [roleId],
  );
}

/** For a caller that has only a number from the browser. */
export function roleIdFrom(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
    throw errors.notFound('That role was not found.');
  }
  return value;
}
