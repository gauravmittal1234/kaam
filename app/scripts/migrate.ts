import { closeDb, getPool } from '@/lib/db';
import { runMigrations } from '@/lib/db/migrate';
import { getLogger } from '@/lib/logger';

async function main(): Promise<void> {
  const log = getLogger();
  try {
    const applied = await runMigrations(getPool());
    log.info('migrate.done', { applied, count: applied.length });
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  getLogger().error('migrate.failed', { err: error });
  process.exitCode = 1;
});
