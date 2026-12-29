import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolClient, QueryResultRow } from 'pg';
import { getPool, inTransactionPlace, type DbOrTx } from './index';
import * as schema from './schema';

/**
 * Plain parameterised SQL, for modules whose queries are easier to read as SQL than as
 * a query builder. Values always travel as parameters ($1, $2, …), never inside the text.
 */
export interface Sql {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<{ rows: R[]; rowCount: number | null }>;
}

/** Run `work` in one transaction. Anything thrown rolls it back. */
export function inSqlTransaction<T>(work: (tx: Sql) => Promise<T>): Promise<T> {
  return inTransactionPlace(() => runSqlTransaction(work));
}

async function runSqlTransaction<T>(work: (tx: Sql) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** The same open transaction for a module that uses the query builder. Only inside `inSqlTransaction`. */
export const builderOn = (tx: Sql): DbOrTx => drizzle(tx as PoolClient, { schema });

/** For single statements outside a transaction. */
export function sqlPool(): Sql {
  return getPool();
}

/** One caller at a time per key, until the transaction ends. */
export async function lockKey(tx: Sql, key: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
}

/** The first row, or null. */
export function first<R>(result: { rows: R[] }): R | null {
  return result.rows[0] ?? null;
}
