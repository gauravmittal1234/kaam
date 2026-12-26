import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { importConnections } from '@/modules/network';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';

let signedIn: Pick<User, 'id' | 'kind'> | null = null;
vi.mock('@/lib/auth', () => ({
  requireRole: async (kind: string) => {
    if (!signedIn) throw errors.unauthenticated();
    if (signedIn.kind !== kind) throw errors.forbidden();
    return signedIn;
  },
}));

const { POST } = await import('./route');

const FILE = new Uint8Array(
  readFileSync(path.resolve(process.cwd(), 'src/test/fixtures/connections-old-format.csv')),
);

let asha: number;
let row: string;

const openedRows = async (): Promise<string[]> =>
  (
    await getPool().query<{ id: number }>(
      'SELECT id FROM connections WHERE linkedin_opened_at IS NOT NULL ORDER BY id',
    )
  ).rows.map((found) => String(found.id));

const post = (id: string, origin: string | null = 'http://localhost:3100') =>
  POST(
    new Request(`http://localhost:3100/api/network/connections/${id}/opened`, {
      method: 'POST',
      headers: { host: 'localhost:3100', ...(origin ? { origin } : {}) },
    }),
    { params: Promise.resolve({ id }) },
  );

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  asha = await createTestUser('asha');
  signedIn = { id: asha, kind: 'candidate' };
  await importConnections(asha, FILE);
  const { rows } = await getPool().query<{ id: number }>(
    'SELECT id FROM connections WHERE user_id = $1 ORDER BY id LIMIT 1',
    [asha],
  );
  row = String(rows[0]?.id);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('POST /api/network/connections/:id/opened', () => {
  it('records the time on that connection only', async () => {
    expect((await post(row)).status).toBe(200);
    expect(await openedRows()).toEqual([row]);
  });

  it('refuses a malformed or unknown id and other sites, and records nothing', async () => {
    expect((await post('1 OR 1=1')).status).toBe(404);
    expect((await post('0')).status).toBe(404);
    expect((await post('2147483647')).status).toBe(404);
    expect((await post(row, 'https://elsewhere.example')).status).toBe(403);
    expect((await post(row, null)).status).toBe(403);
    expect(await openedRows()).toEqual([]);
  });

  it('does nothing for another candidate, a hiring user or someone signed out', async () => {
    signedIn = { id: await createTestUser('ben'), kind: 'candidate' };
    expect((await post(row)).status).toBe(404);
    signedIn = { id: asha, kind: 'hiring' };
    expect((await post(row)).status).toBe(403);
    signedIn = null;
    expect((await post(row)).status).toBe(401);
    expect(await openedRows()).toEqual([]);
  });
});
