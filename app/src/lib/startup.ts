import { ConfigError, getConfig } from '@/lib/config';
import { getPorts } from '@/ports/registry';

/**
 * Run once when a process starts (the web server through `src/instrumentation.ts`, the
 * worker from its entry point). Loads the configuration and builds every adapter, so a
 * process that must not run (production with a development adapter, a missing secret)
 * stops here with a plain message instead of failing later, request by request.
 */
export function checkStartup(): void {
  try {
    getConfig();
    getPorts();
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}
