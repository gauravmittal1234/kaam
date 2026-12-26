import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { listConnections } from '@/modules/assistant/connections';
import { CALLBACK, connect, queryFor, registerApp } from '@/modules/assistant/testing';
import { resetDatabase } from '@/test/db';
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

const actions = await import('./assistant');

let asha: number;
beforeEach(async () => {
  await resetDatabase();
  asha = await createTestUser('asha');
  signedIn = { id: asha, kind: 'candidate' };
});
afterAll(() => closeDb());

const codes = async () =>
  (await getPool().query('SELECT user_id, can_draft FROM oauth_codes ORDER BY id')).rows;

describe('approving and declining an app', () => {
  it('approving makes a code for the signed-in person, with drafting only if they left it on', async () => {
    const query = queryFor(await registerApp()).toString();
    const yes = await actions.approveConnectionAction(query, false);
    expect(yes).toMatchObject({ ok: true });
    const url = new URL((yes as { redirectTo: string }).redirectTo);
    expect(url.href.startsWith(CALLBACK)).toBe(true);
    expect(url.searchParams.get('code')).toMatch(/^rolish_code_/);
    expect(await codes()).toEqual([{ user_id: asha, can_draft: false }]);
  });

  it('declining stores nothing and tells the app', async () => {
    const query = queryFor(await registerApp()).toString();
    const no = await actions.denyConnectionAction(query);
    expect((no as { redirectTo: string }).redirectTo).toContain('error=access_denied');
    expect(await codes()).toEqual([]);
  });

  it('nobody signed in, a hiring account and input of the wrong shape get nothing', async () => {
    const query = queryFor(await registerApp()).toString();
    for (const [input, drafts] of [
      [{ query }, true],
      [query, 'yes'],
      ['x'.repeat(9000), true],
      ['', true],
    ] as const) {
      expect(await actions.approveConnectionAction(input, drafts)).toMatchObject({ ok: false });
    }
    signedIn = null;
    expect(await actions.approveConnectionAction(query, true)).toMatchObject({ ok: false });
    signedIn = { id: await createTestUser('hirer', 'hiring'), kind: 'hiring' };
    expect(await actions.approveConnectionAction(query, true)).toMatchObject({ ok: false });
    expect(await actions.denyConnectionAction(query)).toMatchObject({ ok: false });
    expect(await codes()).toEqual([]);
  });
});

describe('removing an app', () => {
  it('works for your own, and another person’s looks the same as none', async () => {
    await connect(asha);
    const id = (await listConnections(asha))[0]!.connectionId;
    signedIn = { id: await createTestUser('other'), kind: 'candidate' };
    const theirs = await actions.removeConnectionAction(id);
    expect(theirs).toEqual(await actions.removeConnectionAction(999_999));
    expect(theirs).toEqual(await actions.removeConnectionAction('x'));
    expect(theirs).toMatchObject({ ok: false });
    expect(await listConnections(asha)).toHaveLength(1);
    signedIn = { id: asha, kind: 'candidate' };
    expect(await actions.removeConnectionAction(id)).toEqual({ ok: true });
    expect(await listConnections(asha)).toEqual([]);
  });
});
