import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getConfig } from '../config';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
/** A database handle or an open transaction; accept this in query functions. */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

interface DbState {
  pool: Pool;
  db: Db;
}

// Next.js reloads modules in development; keep one pool per process.
const holder = globalThis as typeof globalThis & { __rolishDb?: DbState };

function state(): DbState {
  if (!holder.__rolishDb) {
    const pool = new Pool({ connectionString: getConfig().databaseUrl, max: 10 });
    holder.__rolishDb = { pool, db: drizzle(pool, { schema }) };
  }
  return holder.__rolishDb;
}

export function getPool(): Pool {
  return state().pool;
}

export function getDb(): Db {
  return state().db;
}

/** Close the pool. For scripts, the worker and tests. */
export async function closeDb(): Promise<void> {
  const current = holder.__rolishDb;
  holder.__rolishDb = undefined;
  if (current) await current.pool.end();
}

export { schema };
