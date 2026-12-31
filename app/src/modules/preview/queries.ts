import { sqlPool } from '@/lib/db/tx';
import { SIGNED_IN_ONLY_BOARDS } from '@/lib/job-boards';
import { companyIsReviewedSql } from '@/modules/companies';

/**
 * A job anyone may see: open, nobody's own, not from a board for signed-in people ($2), at a
 * company that is reviewed, public and not on hold.
 */
const IS_PUBLIC = `r.closed_at IS NULL AND r.owner_user_id IS NULL
       AND r.provider <> ALL($2::text[]) AND c.deleted_at IS NULL AND NOT c.is_private AND ${companyIsReviewedSql('c')}`;

/** Of these, the ones that may be shown right now. */
export async function loadStillOpen(roleIds: number[]): Promise<Set<number>> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT r.id FROM roles r INNER JOIN companies c ON c.id = r.company_id
     WHERE r.id = ANY($1::int[]) AND ${IS_PUBLIC}`,
    [roleIds, SIGNED_IN_ONLY_BOARDS],
  );
  return new Set(rows.map((row) => row.id));
}

/** The postings of these jobs, for the ones that may be shown right now. */
export async function loadPublicPostings(
  roleIds: number[],
): Promise<{ id: number; text: string }[]> {
  const { rows } = await sqlPool().query<{ id: number; text: string }>(
    `SELECT r.id, left(r.description_text, 30000) AS text
     FROM roles r INNER JOIN companies c ON c.id = r.company_id
     WHERE r.id = ANY($1::int[]) AND position('@' IN r.title) = 0 AND ${IS_PUBLIC}`,
    [roleIds, SIGNED_IN_ONLY_BOARDS],
  );
  return rows;
}
