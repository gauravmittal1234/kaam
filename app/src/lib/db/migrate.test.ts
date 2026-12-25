import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, getPool } from './index';
import { runMigrations } from './migrate';

const pool = getPool();

function migrationDir(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'kaam-migrate-'));
  for (const [name, sql] of Object.entries(files)) writeFileSync(path.join(dir, name), sql);
  return dir;
}

const insert = (version: string) =>
  `INSERT INTO schema_migrations (version, applied_at, applied_by) VALUES ('${version}', now(), 'test');`;

afterAll(async () => {
  await pool.query('DROP TABLE IF EXISTS zz_migrate_probe');
  await pool.query("DELETE FROM schema_migrations WHERE version LIKE '19990101_%'");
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
    const name = '19990101_0000_probe.sql';
    const dir = migrationDir({
      [name]: `CREATE TABLE zz_migrate_probe (id integer PRIMARY KEY);\n${insert(name)}`,
    });
    expect(await runMigrations(pool, dir)).toEqual([name]);
    expect(await runMigrations(pool, dir)).toEqual([]);
  });

  it('rolls a failing file back completely', async () => {
    const name = '19990101_0001_broken.sql';
    const dir = migrationDir({
      [name]: `CREATE TABLE zz_migrate_broken (id integer PRIMARY KEY);\nSELECT 1/0;\n${insert(name)}`,
    });
    await expect(runMigrations(pool, dir)).rejects.toThrow(/19990101_0001_broken/);
    const { rows } = await pool.query("SELECT to_regclass('zz_migrate_broken') AS t");
    expect(rows[0]?.t).toBeNull();
  });

  it('refuses a file that does not record itself in schema_migrations', async () => {
    const dir = migrationDir({ '19990101_0002_silent.sql': 'SELECT 1;' });
    await expect(runMigrations(pool, dir)).rejects.toThrow(/did not record/);
  });

  it('refuses a badly named file', async () => {
    const dir = migrationDir({ 'add_stuff.sql': 'SELECT 1;' });
    await expect(runMigrations(pool, dir)).rejects.toThrow(/name/i);
  });

  it('refuses an applied file whose contents changed', async () => {
    const name = '19990101_0003_edited.sql';
    const dir = migrationDir({ [name]: `SELECT 1;\n${insert(name)}` });
    await runMigrations(pool, dir);
    writeFileSync(path.join(dir, name), `SELECT 2;\n${insert(name)}`);
    await expect(runMigrations(pool, dir)).rejects.toThrow(/changed/);
  });
});
