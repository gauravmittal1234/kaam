import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { closeDb } from '@/lib/db';
import { registeredHandlers, runWorker } from '@/lib/jobs/worker';
import { getLogger } from '@/lib/logger';
import { checkStartup } from '@/lib/startup';
import { getConfig } from '@/lib/config';
import { ensureSyncScheduled } from '@/modules/roles/jobs';
import './handlers';

/** Entry point for `npm run worker`. Stops cleanly on Ctrl-C or SIGTERM. */
async function main(): Promise<void> {
  checkStartup();
  const workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  const logger = getLogger().child({ worker: workerId });
  const controller = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => controller.abort());
  }
  try {
    if (await ensureSyncScheduled(getConfig().adapters.jobFeed))
      logger.info('roles.sync_scheduled');
    await runWorker({
      workerId,
      handlers: registeredHandlers(),
      logger,
      signal: controller.signal,
    });
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  getLogger().error('worker.crashed', { err: error });
  process.exitCode = 1;
});
