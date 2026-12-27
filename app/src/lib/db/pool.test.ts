import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, getPool, LOCK_TIMEOUT_MS } from './index';
import { inSqlTransaction } from './tx';

afterAll(closeDb);

const pidOf = async (sql: { query: (text: string) => Promise<{ rows: unknown[] }> }) =>
  ((await sql.query('SELECT pg_backend_pid() AS pid')).rows[0] as { pid: number }).pid;

describe('the database pool', () => {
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
});
