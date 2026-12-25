import type { Pool } from 'pg';
import { getPool } from '@/lib/db';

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

const TABLES = ['audit_logs', 'sessions', 'login_codes', 'jobs', 'dev_mail', 'users', 'companies'];

/** Empty every application table. Test database only. */
export async function resetDatabase(pool: Pool = getPool()): Promise<void> {
  await assertTestDatabase(pool);
  await pool.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
}
