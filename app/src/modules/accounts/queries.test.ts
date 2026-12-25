import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { getCompanyById } from './queries';

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

describe('getCompanyById', () => {
  it('returns the company, or null when it is missing or deleted', async () => {
    const { rows } = await getPool().query<{ id: number }>(
      "INSERT INTO companies (name, email_domain) VALUES ('Lantern Labs (fictional)', 'lanternlabs.example') RETURNING id",
    );
    const id = rows[0]?.id as number;
    expect(await getCompanyById(id)).toMatchObject({ id, name: 'Lantern Labs (fictional)' });
    expect(await getCompanyById(id + 1)).toBeNull();
    await getPool().query('UPDATE companies SET deleted_at = now() WHERE id = $1', [id]);
    expect(await getCompanyById(id)).toBeNull();
  });
});
