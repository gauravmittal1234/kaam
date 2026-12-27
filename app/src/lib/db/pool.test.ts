import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, getDb, getPool, LOCK_TIMEOUT_MS, maxTransactions } from './index';
import { getConfig } from '../config';
import { inSqlTransaction } from './tx';

afterAll(closeDb);

const pidOf = async (sql: { query: (text: string) => Promise<{ rows: unknown[] }> }) =>
  ((await sql.query('SELECT pg_backend_pid() AS pid')).rows[0] as { pid: number }).pid;

describe('the database pool', () => {
  it('always leaves a connection for what a transaction reads outside itself', () => {
    for (let size = 2; size <= 50; size += 1) {
      expect(maxTransactions(size)).toBeGreaterThanOrEqual(1);
      expect(maxTransactions(size)).toBeLessThan(size);
    }
  });

  it('limits how long a statement waits for a lock', async () => {
    const { rows } = await getPool().query(
      "SELECT setting::int AS ms FROM pg_settings WHERE name = 'lock_timeout'",
    );
    expect(rows).toEqual([{ ms: LOCK_TIMEOUT_MS }]);
  });

  it('goes on after an unused connection is cut', async () => {
    const pool = getPool();
    const [held, other] = [await pool.connect(), await pool.connect()];
    const pid = await pidOf(held);
    held.release();
    const removed = new Promise((resolve) => pool.once('remove', resolve));
    await other.query('SELECT pg_terminate_backend($1)', [pid]);
    await removed;
    other.release();
    expect((await pool.query('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
  });

  it('fails only the work whose connection is cut inside a transaction', async () => {
    const work = inSqlTransaction(async (tx) => {
      const pid = await pidOf(tx);
      await getPool().query('SELECT pg_terminate_backend($1)', [pid]);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await tx.query('SELECT 1');
    });
    await expect(work).rejects.toThrow();
    expect((await getPool().query('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
  });

  it('lets many transactions read over a second connection at the same moment', async () => {
    let open = 0;
    let most = 0;
    const work = async (read: () => Promise<unknown>) => {
      open += 1;
      most = Math.max(most, open);
      // Long enough for every transaction that may start to have started.
      await new Promise((resolve) => setTimeout(resolve, 50));
      await read();
      // One transaction inside another takes no place, or six of these would stop for good.
      await getDb().transaction((tx) => tx.execute('SELECT 1'));
      open -= 1;
      return 'done';
    };
    const all = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        i % 2
          ? inSqlTransaction(() => work(() => getPool().query('SELECT 1')))
          : getDb().transaction(() => work(() => getDb().execute('SELECT 1'))),
      ),
    );
    expect(all).toEqual(Array.from({ length: 30 }, () => 'done'));
    expect(most).toBe(maxTransactions(getConfig().databasePoolSize));
  });

  it('gives the place back when a transaction fails', async () => {
    const failing = Array.from({ length: 12 }, () =>
      inSqlTransaction(async () => {
        throw new Error('no');
      }),
    );
    const results = await Promise.allSettled(failing);
    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    expect(await inSqlTransaction(async () => 'ran')).toBe('ran');
  });
});
