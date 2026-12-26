import type { Pool } from 'pg';
import { getPool } from '@/lib/db';
import { APPLICATION_TABLES } from './tables';

/** Refuse to run destructive test helpers against anything but a test database. */
export async function assertTestDatabase(pool: Pool = getPool()): Promise<void> {
  const { rows } = await pool.query<{ name: string }>('SELECT current_database() AS name');
  const name = rows[0]?.name ?? '';
  if (!name.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${name}": its name must end in _test.`,
    );
  }
}

/** Empty every application table. Test database only. */
export async function resetDatabase(pool: Pool = getPool()): Promise<void> {
  await assertTestDatabase(pool);
  await pool.query(`TRUNCATE ${APPLICATION_TABLES.join(', ')} RESTART IDENTITY CASCADE`);
}
