import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@/lib/db';

/** The emails counted for one application. The caller holds that application's row lock. */

/** Forget the ones from before `since`, and count the rest. */
export async function countSince(tx: DbOrTx, applicationId: number, since: Date): Promise<number> {
  const from = since.toISOString();
  await tx.execute(
    sql`DELETE FROM application_notices
        WHERE application_id = ${applicationId} AND created_at <= ${from}::timestamptz`,
  );
  const { rows } = await tx.execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM application_notices WHERE application_id = ${applicationId}`,
  );
  return rows[0]?.n ?? 0;
}

export async function addOne(tx: DbOrTx, applicationId: number, now: Date): Promise<void> {
  await tx.execute(
    sql`INSERT INTO application_notices (application_id, created_at)
        VALUES (${applicationId}, ${now.toISOString()}::timestamptz)`,
  );
}
