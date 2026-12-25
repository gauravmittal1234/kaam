import { getConfig } from '@/lib/config';
import { closeDb } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { SEED_USERS, seed } from './seed-data';

async function main(): Promise<void> {
  const log = getLogger();
  if (getConfig().isProduction) throw new Error('Refusing to seed sample data in production.');
  try {
    const result = await seed();
    log.info('seed.done', { ...result, signInAs: SEED_USERS.map((user) => user.displayName) });
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  getLogger().error('seed.failed', { err: error });
  process.exitCode = 1;
});
