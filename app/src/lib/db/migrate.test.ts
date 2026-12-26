import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { getConfig } from '@/lib/config';
import { closeDb, getPool } from './index';
import { runMigrations } from './migrate';

const pool = getPool();
const scratchPools: Pool[] = [];
let scratchCount = 0;

/**
 * A pool that sees only its own empty schema, so each test starts with no migrations
 * applied and cannot disturb the real tables.
 */
async function scratchPool(): Promise<Pool> {
  scratchCount += 1;
  const schema = `zz_migrate_${process.pid}_${scratchCount}`;
  await pool.query(`CREATE SCHEMA ${schema}`);
  const scratch = new Pool({
    connectionString: getConfig().databaseUrl,
    options: `-c search_path=${schema}`,
    max: 2,
  });
  scratchPools.push(scratch);
  return scratch;
}

function migrationDir(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'rolish-migrate-'));
  for (const [name, sql] of Object.entries(files)) writeFileSync(path.join(dir, name), sql);
  return dir;
}

const insert = (version: string) =>
  `INSERT INTO schema_migrations (version, applied_at, applied_by) VALUES ('${version}', now(), 'test');`;
const file = (name: string, sql = 'SELECT 1;') => ({ [name]: `${sql}\n${insert(name)}` });

afterAll(async () => {
  for (const scratch of scratchPools) await scratch.end();
  const { rows } = await pool.query<{ name: string }>(
    "SELECT nspname AS name FROM pg_namespace WHERE nspname LIKE 'zz_migrate_%'",
  );
  for (const { name } of rows) await pool.query(`DROP SCHEMA ${name} CASCADE`);
  await closeDb();
});

describe('runMigrations', () => {
  it('has applied the checked-in migrations to the test database', async () => {
    const { rows } = await pool.query<{ version: string; checksum: string | null }>(
      'SELECT version, checksum FROM schema_migrations ORDER BY version',
    );
    expect(rows.map((row) => row.version)).toContain(
      '20261225_1810_create_companies_and_users.sql',
    );
    expect(rows.every((row) => row.checksum?.length === 64)).toBe(true);
  });

  it('applies a new file once and skips it the second time', async () => {
    const scratch = await scratchPool();
    const name = '19990101_0000_probe.sql';
    const dir = migrationDir(file(name, 'CREATE TABLE zz_migrate_probe (id integer PRIMARY KEY);'));
    expect(await runMigrations(scratch, dir)).toEqual([name]);
    expect(await runMigrations(scratch, dir)).toEqual([]);
  });

  it('rolls a failing file back completely', async () => {
    const scratch = await scratchPool();
    const name = '19990101_0001_broken.sql';
    const dir = migrationDir(
      file(name, 'CREATE TABLE zz_migrate_broken (id integer PRIMARY KEY);\nSELECT 1/0;'),
    );
    await expect(runMigrations(scratch, dir)).rejects.toThrow(/19990101_0001_broken/);
    const { rows } = await scratch.query("SELECT to_regclass('zz_migrate_broken') AS t");
    expect(rows[0]?.t).toBeNull();
  });

  it('refuses a file that does not record itself in schema_migrations', async () => {
    const scratch = await scratchPool();
    const dir = migrationDir({ '19990101_0002_silent.sql': 'SELECT 1;' });
    await expect(runMigrations(scratch, dir)).rejects.toThrow(/did not record/);
  });

  it('refuses a badly named file', async () => {
    const dir = migrationDir({ 'add_stuff.sql': 'SELECT 1;' });
    await expect(runMigrations(await scratchPool(), dir)).rejects.toThrow(/name/i);
  });

  it('refuses an applied file whose contents changed', async () => {
    const scratch = await scratchPool();
    const name = '19990101_0003_edited.sql';
    const dir = migrationDir(file(name));
    await runMigrations(scratch, dir);
    writeFileSync(path.join(dir, name), `SELECT 2;\n${insert(name)}`);
    await expect(runMigrations(scratch, dir)).rejects.toThrow(/changed/);
  });

  it('refuses a new file dated before one that is already applied, and applies nothing', async () => {
    const scratch = await scratchPool();
    const dir = migrationDir(file('19990102_0000_second.sql'));
    await runMigrations(scratch, dir);
    const late = '19990101_0000_late.sql';
    writeFileSync(
      path.join(dir, late),
      `CREATE TABLE zz_migrate_late (id integer PRIMARY KEY);\n${insert(late)}`,
    );
    writeFileSync(
      path.join(dir, '19990103_0000_third.sql'),
      `SELECT 1;\n${insert('19990103_0000_third.sql')}`,
    );
    await expect(runMigrations(scratch, dir)).rejects.toThrow(/out of order: 19990101_0000_late/);
    const { rows } = await scratch.query('SELECT version FROM schema_migrations');
    expect(rows.map((row) => row.version)).toEqual(['19990102_0000_second.sql']);
  });

  it('refuses to run when an applied file is missing from the folder', async () => {
    const scratch = await scratchPool();
    const gone = '19990101_0000_gone.sql';
    const dir = migrationDir({ ...file(gone), ...file('19990102_0000_kept.sql') });
    await runMigrations(scratch, dir);
    rmSync(path.join(dir, gone));
    await expect(runMigrations(scratch, dir)).rejects.toThrow(/missing from .*19990101_0000_gone/);
  });
});
