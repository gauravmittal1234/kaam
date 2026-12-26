import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Pool } from 'pg';

/**
 * Runs the SQL files in `drizzle/` in name order, each in its own transaction.
 * A file is applied once; `schema_migrations` is the record. Every file must insert
 * its own row there, and an applied file must never change, move or disappear afterwards.
 * A new file must be dated after every applied one. Each of these fails the whole run.
 */

const FILE_NAME = /^\d{8}_\d{4}_[a-z0-9_]+\.sql$/;
// Any fixed number: one migrator at a time per database.
const ADVISORY_LOCK = 4_815_162_342;

export const MIGRATIONS_DIR = path.resolve(process.cwd(), 'drizzle');

export async function runMigrations(pool: Pool, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const name of files) {
    if (!FILE_NAME.test(name)) {
      throw new Error(`Migration file name must look like YYYYMMDD_HHMM_description.sql: ${name}`);
    }
  }

  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    varchar(255) PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now(),
        applied_by varchar(255) NOT NULL,
        checksum   char(64)
      )`);
    const { rows } = await client.query<{ version: string; checksum: string | null }>(
      'SELECT version, checksum FROM schema_migrations',
    );
    const known = new Map(rows.map((row) => [row.version, row.checksum]));

    // Both checks run before anything is applied, so a refused run changes nothing.
    const onDisk = new Set(files);
    const missing = [...known.keys()].filter((version) => !onDisk.has(version)).sort();
    if (missing.length > 0) {
      throw new Error(
        `Applied migration files are missing from ${dir}: ${missing.join(', ')}. ` +
          'Restore them; an applied file is never deleted or renamed.',
      );
    }
    const newestApplied = [...known.keys()].sort().at(-1);
    const late = files.filter(
      (name) => !known.has(name) && newestApplied !== undefined && name < newestApplied,
    );
    if (late.length > 0) {
      throw new Error(
        `Migration files out of order: ${late.join(', ')} are dated before ${newestApplied}, ` +
          'which is already applied. Rename them with a later timestamp.',
      );
    }

    for (const name of files) {
      const sqlText = readFileSync(path.join(dir, name), 'utf8');
      const checksum = createHash('sha256').update(sqlText).digest('hex');
      if (known.has(name)) {
        const recorded = known.get(name);
        if (recorded && recorded !== checksum) {
          throw new Error(
            `Migration ${name} changed after it was applied. Add a new file instead.`,
          );
        }
        continue;
      }
      try {
        await client.query('BEGIN');
        await client.query(sqlText);
        const updated = await client.query(
          'UPDATE schema_migrations SET checksum = $1 WHERE version = $2',
          [checksum, name],
        );
        if (updated.rowCount !== 1) {
          throw new Error('the file did not record itself in schema_migrations');
        }
        await client.query('COMMIT');
        applied.push(name);
      } catch (error) {
        await client.query('ROLLBACK');
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Migration ${name} failed: ${reason}`, { cause: error });
      }
    }
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK]).catch(() => undefined);
    client.release();
  }
}
