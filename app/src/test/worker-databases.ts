/**
 * Test files share tables and empty them as they go, so two files may run side by side only
 * on different databases. Each Vitest worker gets its own, named after the base test
 * database: `kaam_test` gives `kaam_w1_test`, `kaam_w2_test` and so on. The base database
 * itself is left to the browser tests.
 */
export const TEST_WORKERS = 4;

export function baseTestDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.TEST_DATABASE_URL?.trim() || 'postgres://localhost/kaam_test';
}

export function databaseNameOf(connectionString: string): string {
  return decodeURIComponent(new URL(connectionString).pathname.slice(1));
}

export function workerDatabaseUrl(base: string, worker: number): string {
  const name = databaseNameOf(base);
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(
      `Refusing to run tests against database "${name}": its name must end in _test.`,
    );
  }
  if (!Number.isInteger(worker) || worker < 1 || worker > TEST_WORKERS) {
    throw new Error(`No test database for worker ${worker}.`);
  }
  const url = new URL(base);
  url.pathname = `/${name.replace(/_test$/, `_w${worker}_test`)}`;
  return url.toString();
}
