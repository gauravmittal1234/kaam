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
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

const actions = await import('./network');
const { POST } = await import('../api/network/connections/route');

const fixture = (name: string) =>
  new Uint8Array(readFileSync(path.resolve(process.cwd(), 'src/test/fixtures', name)));
const OLD = fixture('connections-old-format.csv');
const ORIGIN = 'http://localhost:3100';

function upload(bytes: Uint8Array | null, origin: string | null = ORIGIN): Request {
  const form = new FormData();
  if (bytes) {
    form.set(
      'file',
      new File([bytes as Uint8Array<ArrayBuffer>], '../../Connections.csv', { type: 'text/csv' }),
    );
  }
  return new Request(`${ORIGIN}/api/network/connections`, {
    method: 'POST',
    body: form,
    headers: { host: 'localhost:3100', ...(origin ? { origin } : {}) },
  });
}

let asha: Pick<User, 'id' | 'kind'>;
let ben: Pick<User, 'id' | 'kind'>;
let hira: Pick<User, 'id' | 'kind'>;
let ashaRow: number;

const snapshot = async () =>
  JSON.stringify(
    (
      await getPool().query(
        'SELECT id, user_id, company_name, role_group, linkedin_opened_at FROM connections ORDER BY id',
      )
    ).rows,
  );

/** Every action, called on one of Asha's connections. */
const calls = (): [string, () => Promise<{ ok: boolean; error?: string }>][] => [
  ['list', () => actions.listConnectionsAction({})],
  ['set a company', () => actions.setConnectionCompanyAction([ashaRow], 'Fernhill Labs')],
  ['set a role group', () => actions.setConnectionRoleGroupAction(ashaRow, 'design')],
  ['delete one', () => actions.deleteConnectionAction(ashaRow)],
  ['delete all', () => actions.deleteAllConnectionsAction()],
  ['sort with AI', () => actions.sortRoleGroupsWithAiAction()],
];

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  asha = { id: await createTestUser('asha'), kind: 'candidate' };
  ben = { id: await createTestUser('ben'), kind: 'candidate' };
  hira = { id: await createTestUser('hira', 'hiring'), kind: 'hiring' };
  await importConnections(asha.id, OLD);
  const { rows } = await getPool().query<{ id: number }>(
    'SELECT id FROM connections WHERE user_id = $1 ORDER BY id LIMIT 1',
    [asha.id],
  );
  ashaRow = (rows[0] as { id: number }).id;
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('network actions', () => {
  it.each(calls().map(([name], index) => [name, index] as const))(
    'refuses to %s when signed out or signed in as a hiring user',
    async (_name, index) => {
      const before = await snapshot();
      for (const [who, message] of [
        [null, /sign in/i],
        [hira, /access/i],
      ] as const) {
        signedIn = who;
        const result = await (calls()[index] as ReturnType<typeof calls>[number])[1]();
        expect(result).toMatchObject({ ok: false, error: expect.stringMatching(message) });
      }
      expect(await snapshot()).toBe(before);
    },
  );

  it('another candidate cannot read, change or delete the first candidate’s connection', async () => {
    const before = await snapshot();
    signedIn = ben;
    const listed = await actions.listConnectionsAction({});
    expect(listed).toMatchObject({ ok: true, list: { items: [], total: 0 } });
    const onOneRow = ['set a company', 'set a role group', 'delete one'];
    const rowCalls = calls().filter(([name]) => onOneRow.includes(name));
    expect(rowCalls).toHaveLength(onOneRow.length);
    for (const [name, call] of rowCalls) {
      expect(await call(), name).toEqual({ ok: false, error: 'That connection was not found.' });
    }
    expect(await actions.deleteAllConnectionsAction()).toEqual({ ok: true, deleted: 0 });
    expect(await snapshot()).toBe(before);
  });

  it('gives one answer for a malformed id', async () => {
    signedIn = asha;
    for (const bad of ['1', 0, -1, 1.5, null, {}, 2 ** 31]) {
      expect(await actions.deleteConnectionAction(bad)).toEqual({
        ok: false,
        error: 'That connection was not found.',
      });
    }
  });

  it('works for the owner', async () => {
    signedIn = asha;
    expect(await actions.setConnectionCompanyAction([ashaRow], 'Fernhill Labs')).toEqual({
      ok: true,
      updated: 1,
    });
    const listed = await actions.listConnectionsAction({ companyKey: 'fernhill labs' });
    expect(listed).toMatchObject({ ok: true, list: { total: 1 } });
    expect(await actions.deleteConnectionAction(ashaRow)).toEqual({ ok: true });
  });
});

describe('POST /api/network/connections', () => {
  it('needs a candidate session and a request from this site', async () => {
    signedIn = null;
    expect((await POST(upload(OLD))).status).toBe(401);
    signedIn = hira;
    expect((await POST(upload(OLD))).status).toBe(403);
    signedIn = ben;
    expect((await POST(upload(OLD, 'https://evil.example'))).status).toBe(403);
    expect((await POST(upload(OLD, null))).status).toBe(403);
    const { rows } = await getPool().query('SELECT 1 FROM connections WHERE user_id = $1', [
      ben.id,
    ]);
    expect(rows).toEqual([]);
  });

  it('stores the file’s people for the caller only and answers with counts', async () => {
    signedIn = ben;
    const response = await POST(upload(OLD));
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({
      ok: true,
      summary: { format: 'with_company', total: 6, added: 6, updated: 0, missing: 0, skipped: 0 },
    });
    const { rows } = await getPool().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM connections WHERE user_id = $1',
      [ben.id],
    );
    expect(rows[0]?.n).toBe(6);
  });

  it('refuses a missing file, a file that is not a connections CSV and one that is too big', async () => {
    signedIn = ben;
    const missing = await POST(upload(null));
    expect(missing.status).toBe(400);
    const pdf = await POST(upload(new TextEncoder().encode('%PDF-1.7 not a csv')));
    expect(pdf.status).toBe(400);
    expect((await pdf.json()).error).toMatch(/CSV/);
    const big = await POST(upload(new Uint8Array(5 * 1024 * 1024 + 1).fill(65)));
    expect(big.status).toBe(400);
    expect((await big.json()).error).toMatch(/5 MB/);
  });
});
