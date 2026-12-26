import { baseTestDatabaseUrl, workerDatabaseUrl } from './worker-databases';

// Runs before each test file is loaded, so before anything reads the configuration.
const holder = globalThis as typeof globalThis & { __baseTestDatabaseUrl?: string };
holder.__baseTestDatabaseUrl ??= process.env.BASE_TEST_DATABASE_URL ?? baseTestDatabaseUrl();
process.env.BASE_TEST_DATABASE_URL = holder.__baseTestDatabaseUrl;
process.env.TEST_DATABASE_URL = workerDatabaseUrl(
  holder.__baseTestDatabaseUrl,
  Number(process.env.VITEST_POOL_ID),
);
