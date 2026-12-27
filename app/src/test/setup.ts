import { expect } from 'vitest';
import { CONFIG_NAMES } from '@/lib/config';
import { baseTestDatabaseUrl, workerDatabaseUrl } from './worker-databases';

// Runs before each test file is loaded, so before anything reads the configuration.
const holder = globalThis as typeof globalThis & { __baseTestDatabaseUrl?: string };
holder.__baseTestDatabaseUrl ??= process.env.BASE_TEST_DATABASE_URL ?? baseTestDatabaseUrl();
process.env.BASE_TEST_DATABASE_URL = holder.__baseTestDatabaseUrl;
process.env.TEST_DATABASE_URL = workerDatabaseUrl(
  holder.__baseTestDatabaseUrl,
  Number(process.env.VITEST_POOL_ID),
);

/**
 * No test sees the settings of whoever runs it, from their .env files or their shell: it
 * would pass there and fail in CI, or use a real key. Programs that a test starts get the
 * same, because ENV_FILES is in the environment they inherit (see also child-env.ts). Only
 * the opt-in tests against the real AI read the files: LIVE_LLM=1 and a name in .live.test.ts.
 */
const isLive =
  Boolean(process.env.LIVE_LLM) && /\.live\.test\.tsx?$/.test(expect.getState().testPath ?? '');
if (isLive) {
  delete process.env.ENV_FILES;
} else {
  process.env.ENV_FILES = 'off';
  for (const name of CONFIG_NAMES) {
    if (name !== 'NODE_ENV' && name !== 'TEST_DATABASE_URL') delete process.env[name];
  }
}
