import { describe, expect, it } from 'vitest';
import { getPool } from '@/lib/db';
import { TEST_WORKERS, databaseNameOf, workerDatabaseUrl } from './worker-databases';

const BASE = 'postgres://localhost/kaam_test';

describe('worker databases', () => {
  it('gives every worker its own database whose name still ends in _test', () => {
    const names = Array.from({ length: TEST_WORKERS }, (_, n) =>
      databaseNameOf(workerDatabaseUrl(BASE, n + 1)),
    );
    expect(new Set(names).size).toBe(TEST_WORKERS);
    expect(names[0]).toBe('kaam_w1_test');
    for (const name of names) expect(name).toMatch(/_test$/);
  });

  it('refuses a database that is not a test database, and a worker it has none for', () => {
    expect(() => workerDatabaseUrl('postgres://localhost/kaam_dev', 1)).toThrow(/_test/);
    expect(() => workerDatabaseUrl(BASE, 0)).toThrow(/worker 0/);
    expect(() => workerDatabaseUrl(BASE, TEST_WORKERS + 1)).toThrow(/worker/);
  });

  it('is what this test file is connected to', async () => {
    const { rows } = await getPool().query<{ name: string }>('SELECT current_database() AS name');
    expect(rows[0]?.name).toMatch(/_w\d_test$/);
  });
});
