import { Pool } from 'pg';
import { runMigrations } from '@/lib/db/migrate';
import { assertTestDatabase } from './db';
import {
  TEST_WORKERS,
  baseTestDatabaseUrl,
  databaseNameOf,
  workerDatabaseUrl,
} from './worker-databases';

/** Before any test file: create each worker's database if it is missing, and bring it up to date. */
export default async function globalSetup(): Promise<void> {
  const base = baseTestDatabaseUrl();
  const urls = Array.from({ length: TEST_WORKERS }, (_, n) => workerDatabaseUrl(base, n + 1));

  const server = new Pool({ connectionString: base, max: 1 });
  try {
    for (const name of urls.map(databaseNameOf)) {
      const { rowCount } = await server.query('SELECT 1 FROM pg_database WHERE datname = $1', [
        name,
      ]);
      // The name was checked against [a-z0-9_]+_test, so it is safe to place in the statement.
      if (!rowCount) await server.query(`CREATE DATABASE "${name}"`);
    }
  } finally {
    await server.end();
  }

  await Promise.all(
    urls.map(async (connectionString) => {
      const pool = new Pool({ connectionString, max: 2 });
      try {
        await assertTestDatabase(pool);
        await runMigrations(pool);
      } finally {
        await pool.end();
      }
    }),
  );
}
