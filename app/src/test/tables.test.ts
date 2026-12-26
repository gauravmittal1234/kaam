import { expect, it } from 'vitest';
import { getPool } from '@/lib/db';
import { APPLICATION_TABLES } from './tables';

it('names every table the migrations create, so none keeps rows between tests', async () => {
  const { rows } = await getPool().query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       AND table_name <> 'schema_migrations'`,
  );
  expect(rows.map((row) => row.name).sort()).toEqual([...APPLICATION_TABLES].sort());
});
