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

/**
 * Empty every application table and start the numbers again. Test database only.
 *
 * TRUNCATE writes new files for every table and every table that refers to it, a hundred or
 * so, before each test. Deleting only where there is something is many times faster.
 */
export async function resetDatabase(pool: Pool = getPool()): Promise<void> {
  await assertTestDatabase(pool);
  const names = APPLICATION_TABLES.map((name) => `'${name}'`).join(', ');
  await pool.query(`DO $$
    DECLARE t text; s record; has_rows boolean;
    BEGIN
      -- Foreign keys and triggers are for real work; everything goes here.
      SET LOCAL session_replication_role = replica;
      FOREACH t IN ARRAY ARRAY[${names}] LOOP
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', t) INTO has_rows;
        IF has_rows THEN EXECUTE format('DELETE FROM %I', t); END IF;
      END LOOP;
      FOR s IN
        SELECT q.seqrelid::regclass AS name, q.seqstart AS start
        FROM pg_sequence q
        JOIN pg_depend d ON d.objid = q.seqrelid AND d.classid = 'pg_class'::regclass
          AND d.deptype IN ('a', 'i')
        JOIN pg_class c ON c.oid = d.refobjid
        WHERE c.relname IN (${names}) AND pg_sequence_last_value(q.seqrelid) IS NOT NULL
      LOOP
        PERFORM setval(s.name, s.start, false);
      END LOOP;
    END $$`);
}
