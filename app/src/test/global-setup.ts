import { closeDb, getPool } from '@/lib/db';
import { runMigrations } from '@/lib/db/migrate';
import { assertTestDatabase } from './db';

/** Before any test file: bring the test database up to date. */
export default async function globalSetup(): Promise<void> {
  const pool = getPool();
  await assertTestDatabase(pool);
  await runMigrations(pool);
  await closeDb();
}
