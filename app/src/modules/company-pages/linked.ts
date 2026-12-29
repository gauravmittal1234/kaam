import { cache } from 'react';
import { sqlPool } from '@/lib/db/tx';
import { companyIsReviewedSql } from '@/modules/companies';

/**
 * The companies that have a page: those Rolish has looked at itself. One a candidate added for
 * themselves, one nobody has looked at yet and one on hold have none.
 */
export const HAS_PAGE = `c.deleted_at IS NULL AND ${companyIsReviewedSql('c')}`;

/** All of them, once for each page that is drawn: there are some hundreds at most. */
export const listLinkedIds = cache(async (): Promise<Set<number>> => {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT c.id FROM companies c WHERE ${HAS_PAGE}`,
  );
  return new Set(rows.map((row) => row.id));
});
