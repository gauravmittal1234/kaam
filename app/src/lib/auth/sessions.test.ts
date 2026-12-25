import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import {
  SESSION_TTL_MS,
  createSession,
  getSessionUser,
  hashSessionToken,
  revokeSession,
} from './sessions';

const NOW = new Date('2026-12-25T10:00:00Z');
let userId: number;

async function insertUser(email: string): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    "INSERT INTO users (email, kind) VALUES ($1, 'candidate') RETURNING id",
    [email],
  );
  return (rows[0] as { id: number }).id;
}

beforeEach(async () => {
  await resetDatabase();
  userId = await insertUser('asha.demo@example.test');
});
afterAll(() => closeDb());

describe('createSession', () => {
  it('returns a long random token and stores only its hash', async () => {
    const { token, expiresAt } = await createSession(userId, { now: NOW });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expiresAt).toEqual(new Date(NOW.getTime() + SESSION_TTL_MS));
    const { rows } = await getPool().query<{ token_hash: string }>(
      'SELECT token_hash FROM sessions',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).toBe(hashSessionToken(token));
    expect(rows[0]?.token_hash).not.toBe(token);
  });

  it('gives every session a different token', async () => {
    const a = await createSession(userId, { now: NOW });
    const b = await createSession(userId, { now: NOW });
    expect(a.token).not.toBe(b.token);
  });

  it('revokes the session it replaces', async () => {
    const old = await createSession(userId, { now: NOW });
    const next = await createSession(userId, { now: NOW, replaces: old.token });
    expect(await getSessionUser(old.token, { now: NOW })).toBeNull();
    expect((await getSessionUser(next.token, { now: NOW }))?.id).toBe(userId);
  });

  it('does not revoke a session of someone else named as the one to replace', async () => {
    const otherId = await insertUser('other.demo@example.test');
    const theirs = await createSession(otherId, { now: NOW });
    await createSession(userId, { now: NOW, replaces: theirs.token });
    expect((await getSessionUser(theirs.token, { now: NOW }))?.id).toBe(otherId);
  });
});

describe('getSessionUser', () => {
  it('returns the user for a live token', async () => {
    const { token } = await createSession(userId, { now: NOW });
    expect(await getSessionUser(token, { now: NOW })).toMatchObject({
      id: userId,
      email: 'asha.demo@example.test',
      kind: 'candidate',
    });
  });

  it('returns null for a missing, empty or unknown token', async () => {
    expect(await getSessionUser(undefined, { now: NOW })).toBeNull();
    expect(await getSessionUser('', { now: NOW })).toBeNull();
    expect(await getSessionUser('x'.repeat(43), { now: NOW })).toBeNull();
  });

  it('returns null from the moment the session expires', async () => {
    const { token, expiresAt } = await createSession(userId, { now: NOW });
    expect(await getSessionUser(token, { now: new Date(expiresAt.getTime() - 1) })).not.toBeNull();
    expect(await getSessionUser(token, { now: expiresAt })).toBeNull();
  });

  it('returns null when the account has been deleted', async () => {
    const { token } = await createSession(userId, { now: NOW });
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [userId]);
    expect(await getSessionUser(token, { now: NOW })).toBeNull();
  });
});

describe('revokeSession', () => {
  it('ends the session but keeps the row', async () => {
    const { token } = await createSession(userId, { now: NOW });
    await revokeSession(token, { now: NOW });
    expect(await getSessionUser(token, { now: NOW })).toBeNull();
    const { rows } = await getPool().query('SELECT revoked_at FROM sessions');
    expect(rows).toEqual([{ revoked_at: NOW }]);
  });

  it('leaves other sessions of the same user alone', async () => {
    const a = await createSession(userId, { now: NOW });
    const b = await createSession(userId, { now: NOW });
    await revokeSession(a.token, { now: NOW });
    expect(await getSessionUser(b.token, { now: NOW })).not.toBeNull();
  });

  it('ignores an unknown token', async () => {
    await expect(revokeSession('nope', { now: NOW })).resolves.toBeUndefined();
  });
});
