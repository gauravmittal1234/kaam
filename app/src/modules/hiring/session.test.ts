import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/sessions';
import { closeDb, getPool } from '@/lib/db';
import { holdCompany } from '@/modules/companies';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';
import { getHiringPageActor, requireVerifiedHiring, requireVerifiedHiringPage } from './session';

/**
 * The hiring guards against real session rows: only the cookie jar and the framework's
 * redirect are stood in for, so the account, its company and its check come from the
 * database exactly as they do for a real request.
 */
const jar = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (jar.token ? { value: jar.token } : undefined) }),
  // No address on it: a page that is not a job somebody shared.
  headers: async () => new Headers(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

let companyId: number;
async function signIn(
  kind: 'candidate' | 'hiring',
  company: { isVerified: boolean } | null,
): Promise<number> {
  const id = await createTestUser(`${kind}-${Math.random()}`, kind);
  if (company) {
    await getPool().query(
      'UPDATE users SET company_id = $2, is_work_email_verified = $3 WHERE id = $1',
      [id, companyId, company.isVerified],
    );
  }
  jar.token = (await createSession(id)).token;
  return id;
}
const outcome = (work: Promise<unknown>) =>
  work.then(
    () => 'let in',
    (error: { code?: string; message: string }) => error.code ?? error.message,
  );

beforeEach(async () => {
  await resetDatabase();
  jar.token = undefined;
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO companies (name) VALUES ('Harbourline (fictional)') RETURNING id`,
  );
  companyId = (rows[0] as { id: number }).id;
});
afterAll(() => closeDb());

describe('the hiring guards, from a real session', () => {
  it('let a checked hiring user in, for their own company only', async () => {
    const id = await signIn('hiring', { isVerified: true });
    const actor = { userId: id, companyId };
    expect((await requireVerifiedHiringPage()).actor).toEqual(actor);
    expect((await getHiringPageActor()).actor).toEqual(actor);
    expect(await requireVerifiedHiring(companyId)).toEqual(actor);
    expect(await outcome(requireVerifiedHiring(companyId + 1))).toBe('forbidden');
  });

  it('send someone signed out to sign-in', async () => {
    expect(await outcome(requireVerifiedHiringPage())).toBe('redirect /sign-in');
    expect(await outcome(getHiringPageActor())).toBe('redirect /sign-in');
    expect(await outcome(requireVerifiedHiring())).toBe('unauthenticated');
  });

  it('send a candidate to their own home', async () => {
    await signIn('candidate', null);
    expect(await outcome(requireVerifiedHiringPage())).toBe('redirect /home?side=other');
    expect(await outcome(getHiringPageActor())).toBe('redirect /home?side=other');
    expect(await outcome(requireVerifiedHiring())).toBe('forbidden');
  });

  it('send an unchecked user to the check, or tell the page they are not checked', async () => {
    for (const company of [null, { isVerified: false }]) {
      await signIn('hiring', company);
      expect(await outcome(requireVerifiedHiringPage())).toBe('redirect /hiring/verify');
      expect((await getHiringPageActor()).actor).toBeNull();
      expect(await outcome(requireVerifiedHiring())).toBe('forbidden');
    }
  });

  it('say so when Rolish has the company on hold', async () => {
    await signIn('hiring', { isVerified: true });
    expect((await requireVerifiedHiringPage()).isOnHold).toBe(false);
    await holdCompany(companyId, { reason: 'other', by: 'staff:100' });
    expect((await requireVerifiedHiringPage()).isOnHold).toBe(true);
    expect((await getHiringPageActor()).isOnHold).toBe(true);
  });

  it('stop someone whose session was ended', async () => {
    await signIn('hiring', { isVerified: true });
    await getPool().query('UPDATE sessions SET revoked_at = now()');
    expect(await outcome(requireVerifiedHiringPage())).toBe('redirect /sign-in');
  });
});
