import type { PoolClient } from 'pg';
import { getPool } from '@/lib/db';

/** Make a race happen in a known order: hold a lock, let the other side reach it, then let go. */

/** Run `work` in a transaction that holds the named lock, and commit. */
export async function whileHolding<T>(
  key: string,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Resolves once this many connections are waiting for a lock, or after a second without. */
export async function untilSomeoneWaits(waiters = 1): Promise<void> {
  for (let n = 0; n < 50; n += 1) {
    const { rows } = await getPool().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if ((rows[0]?.n ?? 0) >= waiters) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
