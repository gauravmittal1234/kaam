import { sqlPool } from '@/lib/db/tx';
import { companyIsReviewedSql } from '@/modules/companies';

/** Names of the companies Rolish has reviewed and not put on hold: only their roles are shown. */
export async function loadReviewedCompanies(): Promise<Map<number, string>> {
  const { rows } = await sqlPool().query<{ id: number; name: string }>(
    `SELECT c.id, c.name FROM companies c
     WHERE c.deleted_at IS NULL AND ${companyIsReviewedSql('c')}`,
  );
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** Of these, the ones open right now at a company that may still be shown. */
export async function loadStillOpen(roleIds: number[]): Promise<Set<number>> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT r.id FROM roles r INNER JOIN companies c ON c.id = r.company_id
     WHERE r.id = ANY($1::int[]) AND r.closed_at IS NULL
       AND c.deleted_at IS NULL AND ${companyIsReviewedSql('c')}`,
    [roleIds],
  );
  return new Set(rows.map((row) => row.id));
}
