import { Pool } from 'pg';
import { runMigrations } from '../src/lib/db/migrate';
import { APPLICATION_TABLES } from '../src/test/tables';

const EMPTY_TABLES = `TRUNCATE ${APPLICATION_TABLES.join(', ')} RESTART IDENTITY CASCADE`;

/**
 * The worker is started before this runs, and its first queries can lock the same tables
 * in another order. PostgreSQL then stops this statement with a deadlock, having changed
 * nothing, so it is run again. Any other error is a real one.
 */
async function emptyTables(pool: Pool): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await pool.query(EMPTY_TABLES);
      return;
    } catch (error) {
      if ((error as { code?: string }).code !== '40P01' || attempt === 5) throw error;
    }
  }
}

/** Migrate and empty the test database before the browser tests. */
export default async function globalSetup(): Promise<void> {
  const connectionString = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';
  const pool = new Pool({ connectionString });
  try {
    const { rows } = await pool.query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test'))
      throw new Error('End-to-end tests need a database whose name ends in _test.');
    await runMigrations(pool);
    await emptyTables(pool);
  } finally {
    await pool.end();
  }
}
