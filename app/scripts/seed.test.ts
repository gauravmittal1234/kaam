import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { SEED_COMPANY, SEED_USERS, seed } from './seed-data';

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

describe('seed', () => {
  it('creates one fictional company and its users, on reserved test domains only', async () => {
    await seed();
    const { rows: companies } = await getPool().query('SELECT name FROM companies');
    expect(companies).toEqual([{ name: SEED_COMPANY.name }]);
    expect(SEED_COMPANY.name).toMatch(/fictional/i);
    const { rows: users } = await getPool().query<{
      email: string;
      kind: string;
      company_id: number | null;
    }>('SELECT email, kind, company_id FROM users ORDER BY email');
    expect(users).toHaveLength(SEED_USERS.length);
    for (const user of users) {
      expect(user.email).toMatch(/\.(example|test)$/);
      expect(user.company_id === null).toBe(user.kind === 'candidate');
    }
  });

  it('can run twice without duplicating anything', async () => {
    await seed();
    await seed();
    const { rows } = await getPool().query<{ users: number; companies: number }>(
      'SELECT (SELECT count(*)::int FROM users) AS users, (SELECT count(*)::int FROM companies) AS companies',
    );
    expect(rows[0]).toEqual({ users: SEED_USERS.length, companies: 1 });
  });
});
