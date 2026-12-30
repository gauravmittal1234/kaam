import { sqlPool } from '@/lib/db/tx';

/** Whether anybody whose work email was checked hires for this company here. Never who. */
export async function hasSomebodyHere(companyId: number): Promise<boolean> {
  const { rows } = await sqlPool().query<{ is_here: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM users WHERE company_id = $1 AND kind = 'hiring'
       AND is_work_email_verified AND deleted_at IS NULL) AS is_here`,
    [companyId],
  );
  return rows[0]?.is_here ?? false;
}
