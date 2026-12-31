import { readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/worker/handlers';
import { changeEmail, requestEmailChange } from '@/lib/auth/change-email';
import { requestSignInCode, verifySignInCode } from '@/lib/auth/service';
import { createSession, getSessionUser } from '@/lib/auth/sessions';
import { addStaff } from '@/lib/auth/staff';
import { closeDb, getPool } from '@/lib/db';
import { indiaDate, writeDay } from '@/lib/india-time';
import type { User } from '@/lib/db/schema';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';
import { eraseClosedAccount, runAccountUpkeep } from '@/modules/account-deletion/erase';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices, codeIn, loadUser } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import { putAccountBack } from './put-back';
import { readWayBack } from '@/lib/auth/way-back';

const NOW = new Date();
const DAY = 24 * 60 * 60 * 1000;
const after = (ms: number) => new Date(NOW.getTime() + ms);
const LAST_DAY = writeDay(indiaDate(after(7 * DAY)));
const THIEF = 'thief@example.test';

let notices: Notice[];
let asha: User;
beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
  asha = await loadUser(await createTestUser('asha'));
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

const linkIn = (notice: Notice | undefined) =>
  /\/not-me\/([\w-]{43})(?![\w-])/.exec(notice?.body ?? '')?.[1] ?? '';
const reload = (user: Pick<User, 'id'> = asha) => loadUser(user.id);
const sql = async (text: string, params: unknown[] = []) =>
  (await getPool().query(text, params)).rows as Record<string, unknown>[];

/** Whoever holds an open session moves the account. The link that goes to the address before. */
async function move(to: string, now = NOW, user = asha) {
  const current = await reload(user);
  const { token } = await createSession(user.id, { now });
  await requestEmailChange(current, { newEmail: to, sessionToken: token, ip: null }, { now });
  const code = codeIn(notices.at(-1));
  const { sessionToken } = await changeEmail(
    current,
    { newEmail: to, code, sessionToken: token },
    { now },
  );
  const told = notices.at(-1)!;
  expect(told.to).toBe(current.email);
  return { link: linkIn(told), sessionToken };
}
async function signIn(email: string, now = NOW, accountKind: 'candidate' | 'hiring' = 'candidate') {
  const { requestToken } = await requestSignInCode({ email, accountKind, ip: null }, { now });
  const seen = await verifySignInCode(
    { email, code: codeIn(notices.at(-1)), requestToken },
    { now },
  );
  if (seen.kind !== 'account') throw new Error('Signed in as staff.');
  return seen;
}

describe('a thief with an open session', () => {
  it('loses the account at one press: the address, every session, apps, browsers and codes', async () => {
    const { link, sessionToken } = await move(THIEF);
    const [client] = await sql(
      `INSERT INTO oauth_clients (client_key, kind, name, redirect_uris)
       VALUES ('app', 'registered', 'An app', '{https://app.example.test/cb}') RETURNING id`,
    );
    const [grant] = await sql(
      `INSERT INTO oauth_grants (user_id, oauth_client_id, can_draft, resource)
       VALUES ($1, $2, true, 'https://app.example.test/mcp') RETURNING id`,
      [asha.id, client!.id],
    );
    await sql(
      `INSERT INTO oauth_codes (code_hash, user_id, oauth_client_id, redirect_uri, code_challenge, can_draft, resource, expires_at)
       VALUES (repeat('c', 64), $1, $2, 'https://app.example.test/cb', repeat('x', 43), true, 'https://app.example.test/mcp', $3)`,
      [asha.id, client!.id, after(DAY)],
    );
    for (const at of ['panel', 'notetaker']) {
      await sql(
        `INSERT INTO ${at}_tokens (user_id, token_hash, device_label, expires_at)
         VALUES ($1, repeat('a', 64), 'A browser', $2)`,
        [asha.id, after(DAY)],
      );
      await sql(
        `INSERT INTO ${at}_pairing_codes (user_id, code_hash, expires_at) VALUES ($1, repeat('b', 64), $2)`,
        [asha.id, after(DAY)],
      );
    }
    // On the way to a second address, and with a code to delete it asked for before the change.
    await requestEmailChange(
      await reload(),
      { newEmail: 'next@example.test', sessionToken, ip: null },
      { now: NOW },
    );
    const waiting = codeIn(notices.at(-1));

    expect(await putAccountBack(link, { now: after(DAY) })).toBe('done');
    expect((await reload()).email).toBe(asha.email);
    expect(await getSessionUser(sessionToken, { now: after(DAY) })).toBeNull();
    expect(await sql('SELECT 1 FROM sessions WHERE revoked_at IS NULL')).toEqual([]);
    expect(await sql('SELECT 1 FROM oauth_grants WHERE revoked_at IS NULL')).toEqual([]);
    expect(await sql('SELECT 1 FROM oauth_codes')).toEqual([]);
    expect(grant).toBeDefined();
    for (const at of ['panel', 'notetaker']) {
      expect(await sql(`SELECT 1 FROM ${at}_tokens WHERE revoked_at IS NULL`)).toEqual([]);
      expect(await sql(`SELECT 1 FROM ${at}_pairing_codes`)).toEqual([]);
    }
    expect(
      await sql(`SELECT 1 FROM login_codes WHERE user_id IS NOT NULL AND consumed_at IS NULL`),
    ).toEqual([]);
    await expect(
      changeEmail(
        { ...asha, email: THIEF },
        { newEmail: 'next@example.test', code: waiting, sessionToken },
        { now: NOW },
      ),
    ).rejects.toThrow();
    // The thief's address opens a new, empty account, not this one.
    expect((await signIn(THIEF, after(DAY))).user.id).not.toBe(asha.id);
    expect((await signIn(asha.email, after(DAY))).user.id).toBe(asha.id);
  });

  it('cannot take the way back by moving it again: the first address wins', async () => {
    const first = await move(THIEF);
    const second = await move('second@example.test', after(DAY));
    const third = await move('third@example.test', after(2 * DAY));
    // Even after a later address used its own link.
    expect(await putAccountBack(third.link, { now: after(3 * DAY) })).toBe('done');
    expect((await reload()).email).toBe('second@example.test');
    expect(await putAccountBack(first.link, { now: after(3 * DAY) })).toBe('done');
    expect((await reload()).email).toBe(asha.email);
    // And then every later link is over.
    expect(await putAccountBack(second.link, { now: after(3 * DAY) })).toBe('dead');
    expect((await reload()).email).toBe(asha.email);
  });

  it('cannot delete the account while there is a way back', async () => {
    const { link } = await move(THIEF);
    const user = await reload();
    await expect(requestDeletionCode(user, { now: after(DAY) })).rejects.toThrow(LAST_DAY);
    // Not with a code from before the change either: it went to the address of before.
    await putAccountBack(link, { now: after(DAY) });
    const back = await reload();
    await requestDeletionCode(back, { now: after(DAY) });
    await deleteAccount(back, codeIn(notices.at(-1)), { now: after(DAY) });
    expect((await reload()).deletedAt).not.toBeNull();
  });

  it('cannot slip a deletion in with a code it has already', async () => {
    await move(THIEF);
    const user = await reload();
    const [way] = await sql('UPDATE email_changes SET used_at = now() RETURNING id');
    await requestDeletionCode(user, { now: NOW });
    const code = codeIn(notices.at(-1));
    await sql('UPDATE email_changes SET used_at = NULL WHERE id = $1', [way!.id]);
    await expect(deleteAccount(user, code, { now: NOW })).rejects.toThrow(LAST_DAY);
    expect((await reload()).deletedAt).toBeNull();
  });

  it('gains nothing from pressing it at the same moment as a further change', async () => {
    const { link, sessionToken } = await move(THIEF);
    const user = await reload();
    await requestEmailChange(
      user,
      { newEmail: 'next@example.test', sessionToken, ip: null },
      { now: NOW },
    );
    const code = codeIn(notices.at(-1));
    await Promise.allSettled([
      changeEmail(user, { newEmail: 'next@example.test', code, sessionToken }, { now: NOW }),
      putAccountBack(link, { now: NOW }),
    ]);
    expect((await reload()).email).toBe(asha.email);
    expect(await sql('SELECT 1 FROM sessions WHERE revoked_at IS NULL')).toEqual([]);
  });
});

describe('the link', () => {
  it('changes nothing when it is only opened', async () => {
    const { link } = await move(THIEF);
    expect(await readWayBack(link, { now: NOW })).toBe('open');
    expect(await readWayBack(link, { now: NOW })).toBe('open');
    expect((await reload()).email).toBe(THIEF);
    const page = readFileSync(`${__dirname}/[token]/page.tsx`, 'utf8');
    expect(page).not.toMatch(/putAccountBack/);
  });

  it('works once, for seven days, also when pressed twice at once', async () => {
    const { link } = await move(THIEF);
    expect(await putAccountBack(link, { now: after(7 * DAY) })).toBe('dead');
    expect(await readWayBack(link, { now: after(7 * DAY) })).toBe('dead');
    const done = await Promise.all([1, 2, 3].map(() => putAccountBack(link, { now: after(DAY) })));
    expect(done.sort()).toEqual(['dead', 'dead', 'done']);
    expect(await readWayBack(link, { now: after(DAY) })).toBe('dead');
  });

  it('is nothing that can be guessed, or found in the database, the audit log or the logs', async () => {
    const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const { link } = await move(THIEF);
    await putAccountBack(link, { now: NOW });
    const written = [...out.mock.calls, ...err.mock.calls].map(([text]) => String(text)).join('');
    out.mockRestore();
    err.mockRestore();
    expect(written).not.toContain(link);
    expect(JSON.stringify(await sql('SELECT * FROM email_changes'))).not.toContain(link);
    const log = JSON.stringify(await sql('SELECT * FROM audit_logs'));
    expect(log).not.toContain(link);
    expect(log).not.toContain('@');
    expect(log).toContain('account.email_put_back');
    for (const guess of ['', 'x', 'a'.repeat(43), `${link}a`])
      expect(await putAccountBack(guess, { now: NOW })).toBe('dead');
  });

  it('names nobody: neither address is in it, nor in the email that carries it', async () => {
    await move(THIEF);
    const told = notices.at(-1)!;
    expect(told.body).not.toContain(THIEF);
    expect(told.body).not.toContain(asha.email);
    expect(told.body).toContain(LAST_DAY);
  });

  it('is dead for an account that is gone', async () => {
    const { link } = await move(THIEF);
    await sql('UPDATE users SET deleted_at = now() WHERE id = $1', [asha.id]);
    expect(await putAccountBack(link, { now: NOW })).toBe('dead');
  });
});

describe('when the old address has an account of its own by now', () => {
  it('sets the newer one aside whole, and gives the address back to the first', async () => {
    const { link } = await move(THIEF);
    const newer = await signIn(asha.email, after(1000));
    expect(newer.user.id).not.toBe(asha.id);
    await sql('UPDATE users SET display_name = $2 WHERE id = $1', [newer.user.id, 'Kept']);
    expect(await putAccountBack(link, { now: after(DAY) })).toBe('done');
    expect((await reload()).email).toBe(asha.email);
    const aside = await loadUser(newer.user.id);
    expect(aside).toMatchObject({ displayName: 'Kept', deletedAt: null });
    expect(aside.email).toBe(`held-${newer.user.id}@account.invalid`);
    expect(await getSessionUser(newer.sessionToken, { now: after(DAY) })).toBeNull();
    expect((await signIn(asha.email, after(DAY))).user.id).toBe(asha.id);
    const back = notices.find(({ subject }) => /is back/.test(subject));
    expect(back).toMatchObject({ to: asha.email });
    expect(back!.body).toMatch(/newer account/);
  });

  it.each(['staff', 'hiring', 'an older account'])(
    'takes the account out of the thief’s hands when it is %s, and leaves the other alone',
    async (kind) => {
      const { link, sessionToken } = await move(THIEF);
      let other: number | null = null;
      if (kind === 'staff') await addStaff(asha.email, 'Staff Person');
      else if (kind === 'hiring') other = (await signIn(asha.email, after(1000), 'hiring')).user.id;
      else {
        other = await createTestUser('ben');
        await sql(`UPDATE users SET email = $2, created_at = $3 WHERE id = $1`, [
          other,
          asha.email,
          after(-DAY),
        ]);
      }
      expect(await putAccountBack(link, { now: after(DAY) })).toBe('done');
      expect((await reload()).email).toBe(`held-${asha.id}@account.invalid`);
      expect(await getSessionUser(sessionToken, { now: after(DAY) })).toBeNull();
      if (other !== null) expect((await loadUser(other)).email).toBe(asha.email);
      expect(notices.some(({ to, subject }) => to === asha.email && /is safe/.test(subject))).toBe(
        true,
      );
      expect((await signIn(THIEF, after(DAY))).user.id).not.toBe(asha.id);
    },
  );
});

it('tells the address it was moved to, without naming the other', async () => {
  const { link } = await move(THIEF);
  await putAccountBack(link, { now: NOW });
  const told = notices.at(-1)!;
  expect(told.to).toBe(THIEF);
  expect(told.body).not.toContain(asha.email);
});

it('puts the account back also when nobody can be told', async () => {
  const { link } = await move(THIEF);
  overridePorts({ notify: { send: () => Promise.reject(new Error('No answer.')) } });
  expect(await putAccountBack(link, { now: NOW })).toBe('done');
  expect((await reload()).email).toBe(asha.email);
});

it('keeps the old address no longer than the seven days, or than the account', async () => {
  await move(THIEF);
  await runAccountUpkeep({ now: after(6 * DAY) });
  expect(await sql('SELECT 1 FROM email_changes')).toHaveLength(1);
  await runAccountUpkeep({ now: after(7 * DAY) });
  expect(await sql('SELECT 1 FROM email_changes')).toEqual([]);

  await move('again@example.test', after(8 * DAY));
  const later = after(16 * DAY);
  const user = await reload();
  await requestDeletionCode(user, { now: later });
  await deleteAccount(user, codeIn(notices.at(-1)), { now: later });
  await eraseClosedAccount(asha.id, { now: later });
  expect(await sql('SELECT 1 FROM email_changes')).toEqual([]);
});

describe('what else is kept under the address before', () => {
  const join = (email: string) =>
    sql(
      `INSERT INTO waitlist_entries (email, name, kind, notice_version, consented_at,
         confirm_expires_at, created_at) VALUES ($1, 'Asha', 'candidate', 'v1', $2, $2, $2)`,
      [email, after(-DAY)],
    );
  const kept = async (email: string) => [
    (await sql('SELECT 1 FROM login_codes WHERE email = $1', [email])).length,
    (await sql('SELECT 1 FROM waitlist_entries WHERE email = $1', [email])).length,
  ];
  beforeEach(async () => {
    await requestSignInCode(
      { email: asha.email, accountKind: 'candidate', ip: null },
      { now: NOW },
    );
    await join(asha.email);
  });

  it('goes when the way back ends, and not before', async () => {
    await move(THIEF);
    await runAccountUpkeep({ now: after(6 * DAY) });
    expect(await kept(asha.email)).toEqual([1, 1]);
    await runAccountUpkeep({ now: after(7 * DAY) });
    expect(await kept(asha.email)).toEqual([0, 0]);
  });

  it('goes with a deleted account, though its way back was never tidied away', async () => {
    await move(THIEF);
    // An account closed while the way back still ran, however that came about.
    await sql('UPDATE users SET deleted_at = $2 WHERE id = $1', [asha.id, NOW]);
    await sql(
      `INSERT INTO closed_accounts (user_id, kind, email, closed_at, keep_until)
       VALUES ($1, 'candidate', $2, $3::timestamptz, $3::timestamptz + interval '180 days')`,
      [asha.id, THIEF, NOW],
    );
    await eraseClosedAccount(asha.id, { now: after(DAY) });
    expect(await kept(asha.email)).toEqual([0, 0]);
  });

  it('stays when the address opens an account again', async () => {
    const { link } = await move(THIEF);
    expect(await putAccountBack(link, { now: NOW })).toBe('done');
    await runAccountUpkeep({ now: after(7 * DAY) });
    expect(await kept(asha.email)).toEqual([1, 1]);
  });
});
