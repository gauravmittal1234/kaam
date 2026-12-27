import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { MailNotConnectedError } from '@/ports/mail';
import { resetDatabase } from '@/test/db';
import type { FakeGoogle } from '@/test/fake-google';
import { connectMailbox, useFakeGoogle } from '@/test/google';
import { runReconnectNotice } from '@/modules/outreach';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { createTestUser } from '@/test/users';
import { accessTokenFor, disconnectMailbox, getMailbox, markRefused } from './index';

const ASHA = 'asha.fictional@gmail.example';
let google: FakeGoogle;
let stop: () => Promise<void>;
let asha: number;

beforeEach(async () => {
  await resetDatabase();
  ({ google, stop } = await useFakeGoogle());
  asha = await createTestUser('asha');
  await connectMailbox(google, asha, ASHA);
  google.requests.length = 0;
});
afterEach(() => stop());
afterAll(() => closeDb());

const expire = () =>
  getPool().query(`UPDATE mailboxes SET access_token_expires_at = now() + interval '30 seconds'`);

describe('access tokens', () => {
  it('uses the one it has until just before it runs out', async () => {
    const first = await accessTokenFor(asha);
    expect(await accessTokenFor(asha)).toBe(first);
    expect(google.count('POST /token')).toBe(0);
    await expire();
    const second = await accessTokenFor(asha);
    expect(second).not.toBe(first);
    expect(await accessTokenFor(asha)).toBe(second);
    expect(google.count('POST /token')).toBe(1);
  });

  it('makes one refresh for many callers at once', async () => {
    await expire();
    google.refreshDelayMs = 50;
    const tokens = await Promise.all(Array.from({ length: 6 }, () => accessTokenFor(asha)));
    expect(new Set(tokens).size).toBe(1);
    expect(google.count('POST /token')).toBe(1);
  });

  it('makes one refresh when many callers were refused the same token', async () => {
    const refused = await accessTokenFor(asha);
    google.refreshDelayMs = 50;
    const tokens = await Promise.all(
      Array.from({ length: 6 }, () => accessTokenFor(asha, { refused })),
    );
    expect(new Set(tokens).size).toBe(1);
    expect(tokens[0]).not.toBe(refused);
    expect(google.count('POST /token')).toBe(1);
  });

  it('needs reconnecting once Google ends the connection, and stops asking', async () => {
    google.endAccess(ASHA);
    await expire();
    const failure = await accessTokenFor(asha).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(MailNotConnectedError);
    expect(await getMailbox(asha)).toMatchObject({ address: ASHA, status: 'needs_reconnect' });
    await expect(accessTokenFor(asha)).rejects.toBeInstanceOf(MailNotConnectedError);
    expect(google.count('POST /token')).toBe(1);
    const { rows } = await getPool().query('SELECT refresh_token_sealed FROM mailboxes');
    expect(rows[0].refresh_token_sealed).toBeNull();
    // Connecting again brings the same mailbox back.
    const before = (await getMailbox(asha))!.id;
    await connectMailbox(google, asha, ASHA);
    expect(await getMailbox(asha)).toMatchObject({ id: before, status: 'connected' });
    expect(await accessTokenFor(asha)).toMatch(/^ya29/);
  });

  it('tells the candidate once for each time the connection ends, and not after they are back', async () => {
    const notices: Notice[] = [];
    let isDown = true;
    overridePorts({
      notify: {
        send: async (notice) => {
          if (isDown) throw new Error('mail is down');
          notices.push(notice);
        },
      },
    });
    const end = async () => {
      google.endAccess(ASHA);
      await expire();
      await accessTokenFor(asha).catch(() => undefined);
      await accessTokenFor(asha).catch(() => undefined);
    };
    const jobs = async () =>
      (
        await getPool().query<{ payload: { mailboxId: number } }>(
          "SELECT payload FROM jobs WHERE kind = 'mailbox.connection_ended' ORDER BY id",
        )
      ).rows.map((row) => row.payload.mailboxId);
    try {
      await end();
      const [mailboxId, ...others] = await jobs();
      expect(others).toEqual([]);
      // A failed try is tried again; a second run after it went does nothing.
      await expect(runReconnectNotice(mailboxId!)).rejects.toThrow('mail is down');
      isDown = false;
      await Promise.all([runReconnectNotice(mailboxId!), runReconnectNotice(mailboxId!)]);
      expect(notices).toHaveLength(1);
      expect(notices[0]!.subject).toContain('reconnect your Gmail');
      expect(notices[0]!.body).toContain('/preferences#mailbox');
      expect(notices[0]!.body).not.toContain(ASHA);

      await connectMailbox(google, asha, ASHA);
      await runReconnectNotice(mailboxId!);
      expect(notices).toHaveLength(1);
      await end();
      await runReconnectNotice(mailboxId!);
      expect(notices).toHaveLength(2);
    } finally {
      resetPorts();
    }
  });

  it('keeps the connection through an outage at Google', async () => {
    await expire();
    google.failNext(/token/, 503);
    const failure = await accessTokenFor(asha).catch((error: unknown) => error);
    expect(failure).toMatchObject({ kind: 'unavailable' });
    expect(failure).not.toBeInstanceOf(MailNotConnectedError);
    expect(await getMailbox(asha)).toMatchObject({ status: 'connected' });
    expect(await accessTokenFor(asha)).toMatch(/^ya29/);
  });

  it('serves only the mailbox asked for, and only its owner', async () => {
    const { id } = (await getMailbox(asha))!;
    expect(await accessTokenFor(asha, { mailboxId: id })).toMatch(/^ya29/);
    await expect(accessTokenFor(asha, { mailboxId: id + 1 })).rejects.toBeInstanceOf(
      MailNotConnectedError,
    );
    const ravi = await createTestUser('ravi');
    await expect(accessTokenFor(ravi, { mailboxId: id })).rejects.toBeInstanceOf(
      MailNotConnectedError,
    );
  });

  it('treats tokens moved to another person’s row as no connection', async () => {
    const ravi = await createTestUser('ravi');
    await getPool().query('UPDATE mailboxes SET user_id = $1', [ravi]);
    await expect(accessTokenFor(ravi)).rejects.toBeInstanceOf(MailNotConnectedError);
    expect(await getMailbox(ravi)).toMatchObject({ status: 'needs_reconnect' });
    expect(google.count('POST /token')).toBe(0);
  });

  it('moves a connection to a new key at its next refresh, so the old key can go', async () => {
    const keys = (now: number, before?: number) => {
      const key = (byte: number) => Buffer.alloc(32, byte).toString('base64');
      process.env.TOKEN_ENCRYPTION_KEY = key(now);
      if (before) process.env.TOKEN_ENCRYPTION_KEY_PREVIOUS = key(before);
      else delete process.env.TOKEN_ENCRYPTION_KEY_PREVIOUS;
      resetConfig();
    };
    try {
      keys(1);
      await connectMailbox(google, asha, ASHA);
      keys(2, 1);
      await expire();
      await accessTokenFor(asha);
      keys(2);
      await expire();
      expect(await accessTokenFor(asha)).toMatch(/^ya29/);
    } finally {
      delete process.env.TOKEN_ENCRYPTION_KEY;
      delete process.env.TOKEN_ENCRYPTION_KEY_PREVIOUS;
    }
  });

  it('marks a mailbox Gmail refuses, unless its token has been replaced since', async () => {
    const old = await accessTokenFor(asha);
    const next = await accessTokenFor(asha, { refused: old });
    await markRefused(asha, old);
    expect(await getMailbox(asha)).toMatchObject({ status: 'connected' });
    await markRefused(asha, next);
    expect(await getMailbox(asha)).toMatchObject({ status: 'needs_reconnect' });
  });
});

describe('disconnecting a mailbox', () => {
  it('ends the access at Google and erases the tokens', async () => {
    const { id } = (await getMailbox(asha))!;
    const cleaned: number[] = [];
    expect(
      await disconnectMailbox(asha, async (_tx, mailboxId) => void cleaned.push(mailboxId)),
    ).toBe('revoked');
    expect(cleaned).toEqual([id]);
    expect(google.hasAccess(ASHA)).toBe(false);
    expect(await getMailbox(asha)).toBeNull();
    const { rows } = await getPool().query('SELECT * FROM mailboxes');
    expect(rows[0]).toMatchObject({
      status: 'disconnected',
      refresh_token_sealed: null,
      access_token_sealed: null,
    });
    expect(await disconnectMailbox(asha, async () => undefined)).toBe('not_connected');
  });

  it('erases them also when Google cannot be reached, and says so', async () => {
    google.failNext(/revoke/, 503);
    expect(await disconnectMailbox(asha, async () => undefined)).toBe('not_told');
    expect(await getMailbox(asha)).toBeNull();
    expect(google.hasAccess(ASHA)).toBe(true);
  });

  it('counts a connection Google had already ended as ended', async () => {
    google.endAccess(ASHA);
    expect(await disconnectMailbox(asha, async () => undefined)).toBe('revoked');
  });

  it('keeps everything when the clean-up fails', async () => {
    await expect(
      disconnectMailbox(asha, async () => {
        throw new Error('no');
      }),
    ).rejects.toThrow('no');
    expect(await getMailbox(asha)).not.toBeNull();
  });

  it('wins over a refresh that is running', async () => {
    await expire();
    google.refreshDelayMs = 100;
    const refresh = accessTokenFor(asha).catch(() => null);
    await new Promise((done) => setTimeout(done, 30));
    await disconnectMailbox(asha, async () => undefined);
    await refresh;
    const { rows } = await getPool().query('SELECT status, access_token_sealed FROM mailboxes');
    expect(rows).toEqual([{ status: 'disconnected', access_token_sealed: null }]);
  });

  it('frees the address for someone else, and brings the same mailbox back on reconnect', async () => {
    const { id } = (await getMailbox(asha))!;
    await disconnectMailbox(asha, async () => undefined);
    await connectMailbox(google, asha, 'asha.other@gmail.example');
    expect((await getMailbox(asha))!.id).not.toBe(id);
    await disconnectMailbox(asha, async () => undefined);
    await connectMailbox(google, asha, ASHA);
    expect(await getMailbox(asha)).toMatchObject({ id, status: 'connected' });
    await disconnectMailbox(asha, async () => undefined);
    const ravi = await createTestUser('ravi');
    expect((await connectMailbox(google, ravi, ASHA)).outcome).toBe('connected');
  });
});
