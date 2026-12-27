import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getConfig } from '../config';
import { getLogger } from '../logger';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
/** A database handle or an open transaction; accept this in query functions. */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * No statement waits longer than this for a lock. Without a limit, two pieces of work that
 * wait for each other across connections would hold both, and everything behind them, for good.
 */
export const LOCK_TIMEOUT_MS = 60_000;

interface DbState {
  pool: Pool;
  db: Db;
}

// Next.js reloads modules in development; keep one pool per process.
const holder = globalThis as typeof globalThis & { __rolishDb?: DbState };

function state(): DbState {
  if (!holder.__rolishDb) {
    const pool = new Pool({
      connectionString: getConfig().databaseUrl,
      max: 10,
      lock_timeout: LOCK_TIMEOUT_MS,
    });
    // Without a listener, a connection that drops while nobody is using it (the database
    // restarts, the network blinks) would end the whole process. The pool opens a new one.
    pool.on('connect', (client) => {
      client.on('error', (error) => getLogger().warn('db.connection_lost', { err: error }));
    });
    pool.on('error', () => undefined);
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
