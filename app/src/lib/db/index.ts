import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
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

/**
 * How many transactions may be open at once in this process. Code inside a transaction may
 * read through `getDb()`, which takes a second connection. If transactions could hold every
 * connection, each would wait for one that only another could give back. The rest of the pool
 * is always left for single statements, which end by themselves.
 */
export const maxTransactions = (poolSize: number): number =>
  Math.max(1, Math.floor(poolSize * 0.6));
/** Waiting longer than this for a connection is an error, not a page that never loads. */
const CONNECTION_TIMEOUT_MS = 30_000;

interface DbState {
  pool: Pool;
  db: Db;
  /** How many transactions may be open at once. */
  places: number;
  /** Transactions open now, and the work waiting for a place. */
  open: number;
  waiting: (() => void)[];
  /** Set while running inside a transaction. */
  inside: AsyncLocalStorage<true>;
}

/** Run a whole transaction in one of the places. One inside another needs no place of its own. */
export async function inTransactionPlace<T>(work: () => Promise<T>): Promise<T> {
  const current = state();
  if (current.inside.getStore()) return work();
  // A place that is given back goes straight to the first in line, so `open` stays the same.
  if (current.open >= current.places) {
    await new Promise<void>((resolve) => current.waiting.push(resolve));
  } else {
    current.open += 1;
  }
  try {
    return await current.inside.run(true, work);
  } finally {
    const next = current.waiting.shift();
    if (next) next();
    else current.open -= 1;
  }
}

// Next.js reloads modules in development; keep one pool per process.
const holder = globalThis as typeof globalThis & { __rolishDb?: DbState };

function state(): DbState {
  if (!holder.__rolishDb) {
    const { databaseUrl, databasePoolSize } = getConfig();
    const pool = new Pool({
      connectionString: databaseUrl,
      max: databasePoolSize,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      // A statement, not a start-up setting: Supabase's connection pooler drops those silently.
      // The pool waits for it before anybody gets the connection.
      onConnect: async (client) => {
        await client.query(`SET lock_timeout = ${LOCK_TIMEOUT_MS}`);
      },
    });
    // Without a listener, a connection that drops while nobody is using it (the database
    // restarts, the network blinks) would end the whole process. The pool opens a new one.
    pool.on('connect', (client) => {
      client.on('error', (error) => getLogger().warn('db.connection_lost', { err: error }));
    });
    pool.on('error', () => undefined);
    const db = drizzle(pool, { schema });
    const transaction = db.transaction.bind(db);
    db.transaction = (work, config) => inTransactionPlace(() => transaction(work, config));
    holder.__rolishDb = {
      pool,
      db,
      places: maxTransactions(databasePoolSize),
      open: 0,
      waiting: [],
      inside: new AsyncLocalStorage(),
    };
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
