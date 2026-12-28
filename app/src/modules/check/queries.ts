import { sqlPool } from '@/lib/db/tx';
import { companyIsReviewedSql } from '@/modules/companies';
import type { JobFeedProvider } from '@/ports/job-feed';

/**
 * All that /check may know. A company somebody added for themselves, one that waits for review
 * and one on hold do not exist here, and neither does a job that belongs to one person: strangers
 * must not be able to tell that they are on record.
 */
const IS_KNOWN = `c.deleted_at IS NULL AND NOT c.is_private AND ${companyIsReviewedSql('c')}`;

export interface KnownCompany {
  id: number;
  name: string;
  /** Its website, then the domain its people write from, where that is another. */
  domains: string[];
  board: { provider: JobFeedProvider; token: string } | null;
}

export async function loadKnownCompanies(): Promise<KnownCompany[]> {
  const { rows } = await sqlPool().query<{
    id: number;
    name: string;
    website: string | null;
    mail: string | null;
    provider: JobFeedProvider | null;
    token: string | null;
  }>(
    `SELECT c.id, c.name, c.website_domain AS website, c.email_domain AS mail,
       c.board_provider AS provider, c.board_token AS token
     FROM companies c WHERE ${IS_KNOWN} ORDER BY c.id`,
  );
  return rows.map(({ id, name, website, mail, provider, token }) => ({
    id,
    name: name.replace(/\s*\(fictional\)$/i, ''),
    domains: [...new Set([website, mail].filter((domain) => domain !== null))],
    board: provider && token ? { provider, token } : null,
  }));
}

/** When Rolish first read this job on the board of a company it knows. */
export async function loadFirstSeen(
  companyId: number,
  provider: JobFeedProvider,
  externalId: string,
): Promise<Date | null> {
  const { rows } = await sqlPool().query<{ at: Date }>(
    `SELECT r.first_seen_at AS at FROM roles r INNER JOIN companies c ON c.id = r.company_id
     WHERE r.company_id = $1 AND r.provider = $2 AND r.external_id = $3
       AND r.owner_user_id IS NULL AND ${IS_KNOWN}`,
    [companyId, provider, externalId],
  );
  return rows[0]?.at ?? null;
}
