import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { companyIsReviewedSql, companyMayBeWrittenToSql } from '@/modules/companies';
import type { RoleToReach } from '@/modules/pitch';

/** What is stored about these roles and how each is applied to, in one query. */

export interface RouteRole extends RoleToReach {
  isOpen: boolean;
  applyUrl: string;
  /** The company may have a pitch sent to it. */
  mayBeWrittenTo: boolean;
  /** Posted here with "apply on Rolish". */
  asksRolish: boolean;
  /** Its company is reviewed and has somebody who can receive an application. */
  canReceive: boolean;
}

/** A role of somebody else's own is left out, like one that does not exist. */
export async function loadRouteRoles(userId: number, roleIds: number[]): Promise<RouteRole[]> {
  if (roleIds.length === 0) return [];
  const { rows } = await getDb().execute<{
    role_id: number;
    company_id: number;
    title: string;
    department: string | null;
    description_text: string;
    apply_url: string;
    is_open: boolean;
    is_direct: boolean;
    website_domain: string | null;
    size_band: string | null;
    may_be_written_to: boolean;
    asks_rolish: boolean;
    can_receive: boolean;
    site_emails: string[] | null;
  }>(sql`
    SELECT r.id AS role_id, r.company_id, r.title, r.department, r.description_text, r.apply_url,
           r.closed_at IS NULL AS is_open, r.provider = 'direct' AS is_direct,
           c.website_domain, c.size_band,
           ${sql.raw(companyMayBeWrittenToSql('c'))} AS may_be_written_to,
           coalesce(p.apply_method = 'kaam', false) AS asks_rolish,
           (${sql.raw(companyIsReviewedSql('c'))} AND EXISTS (
             SELECT 1 FROM users u WHERE u.company_id = c.id AND u.kind = 'hiring'
               AND u.is_work_email_verified AND u.deleted_at IS NULL)) AS can_receive,
           (SELECT array_agg(e.email ORDER BY (g.kind = 'careers') DESC, g.id, e.place)
              FROM company_research_pages g
              CROSS JOIN LATERAL unnest(g.contact_emails) WITH ORDINALITY AS e(email, place)
             WHERE g.company_id = c.id AND g.deleted_at IS NULL) AS site_emails
      FROM roles r
      INNER JOIN companies c ON c.id = r.company_id AND c.deleted_at IS NULL
      LEFT JOIN posted_roles p
        ON p.role_id = r.id AND p.company_id = r.company_id AND r.provider = 'kaam'
     WHERE r.id = ANY(${sql.param(roleIds)}::int[])
       AND (r.owner_user_id IS NULL OR r.owner_user_id = ${userId})`);
  return rows.map((row) => ({
    roleId: row.role_id,
    companyId: row.company_id,
    title: row.title,
    department: row.department,
    descriptionText: row.description_text,
    isDirect: row.is_direct,
    websiteDomain: row.website_domain,
    sizeBand: row.size_band,
    siteEmails: row.site_emails ?? [],
    isOpen: row.is_open,
    applyUrl: row.apply_url,
    mayBeWrittenTo: row.may_be_written_to,
    asksRolish: row.asks_rolish,
    canReceive: row.can_receive,
  }));
}
