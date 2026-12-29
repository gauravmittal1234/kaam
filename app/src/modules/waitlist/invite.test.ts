import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import type { AppError } from '@/lib/errors';
import type { Notice } from '@/ports/notify';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import {
  askForInvite,
  askToLeave,
  confirmEntry,
  exportWaitlist,
  inviteFromWaitlist,
  inviteNotice,
  isInviteRequestOn,
  leaveWaitlist,
  listWaitlist,
  readConfirmLink,
  sendWaitlistMail,
  WAITLIST_MAIL_JOB,
} from './index';

const NOW = new Date('2026-12-29T06:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const EMAIL = 'asha@example.test';
const ask = (over: object = {}, minutes = 0, ip: string | null = null) =>
  askForInvite(
    {
      as: 'candidate',
      email: 'Asha@Example.Test',
      agree: 'yes',
      notice: inviteNotice().version,
      ...over,
    },
    { ip, now: at(minutes) },
  );
const set = (name: string, value: string | undefined) => {
  vi.stubEnv(name, value);
  resetConfig();
};
const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => 'no error',
    (error: AppError) => error.code,
  );
const count = async (table: string) =>
  Number((await getPool().query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n);

let notices: Notice[];
async function deliver(minutes = 0): Promise<Notice> {
  const { rows } = await getPool().query<{ id: number; payload: Record<string, unknown> }>(
    `DELETE FROM jobs WHERE kind = $1 RETURNING id, payload`,
    [WAITLIST_MAIL_JOB],
  );
  for (const job of rows) await sendWaitlistMail(job.payload, { now: at(minutes) });
  return notices.at(-1) as Notice;
}
const linkIn = (notice: Notice, what: 'confirm' | 'leave') =>
  new RegExp(`/waitlist/${what}/([\\w-]{43})\\b`).exec(notice.body)?.[1] ?? '';

beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
  set('INVITE_REQUESTS_ENABLED', '1');
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('asking for an invite', () => {
  it('is off until it is turned on, and then keeps nothing', async () => {
    set('INVITE_REQUESTS_ENABLED', undefined);
    expect(isInviteRequestOn()).toBe(false);
    expect(await codeOf(ask())).toBe('forbidden');
    expect(await count('waitlist_entries')).toBe(0);
    expect(await count('waitlist_requests')).toBe(0);
  });

  it('keeps an address and a side, with what was agreed to, and nothing else', async () => {
    await ask({ name: 'Somebody', role: 'King', as: 'hiring' });
    const { rows } = await getPool().query('SELECT * FROM waitlist_entries');
    expect(rows).toMatchObject([
      {
        email: EMAIL,
        kind: 'hiring',
        name: '',
        wanted: null,
        notice_version: inviteNotice().version,
        confirmed_at: null,
      },
    ]);
  });

  it('needs the box, the current words, a real address and one of the two sides', async () => {
    for (const bad of [
      { agree: undefined },
      { notice: 'invite-2020-01-01.000000000000' },
      { email: 'asha@' },
      { as: 'insider' },
      { as: undefined },
    ])
      expect(await codeOf(ask(bad)), JSON.stringify(bad)).toBe('validation');
    expect(await count('waitlist_entries')).toBe(0);
  });

  it('counts only once the button in the email was pressed', async () => {
    await ask();
    const mail = await deliver();
    expect(mail.to).toBe(EMAIL);
    expect(mail.subject).toMatch(/invite/i);
    expect(mail.body).not.toMatch(/not set|early access/);
    expect((await listWaitlist()).entries).toEqual([]);
    const token = linkIn(mail, 'confirm');
    expect(await readConfirmLink(token, { now: at(1) })).toEqual({
      state: 'ready',
      isInvite: true,
      name: '',
      kind: 'candidate',
      wanted: null,
    });
    expect(await confirmEntry(token, { now: at(1) })).toBe(true);
    expect((await listWaitlist()).entries).toMatchObject([{ email: EMAIL, name: '' }]);
    expect(await exportWaitlist()).toContain(EMAIL);
  });

  it('is limited for a network, and for one address, without saying so', async () => {
    for (let n = 0; n < 10; n += 1) await ask({ email: `p${n}@example.test` }, 0, '203.0.113.9');
    expect(await codeOf(ask({ email: 'p10@example.test' }, 0, '203.0.113.9'))).toBe('rate_limited');
    for (const minutes of [0, 5, 10, 15, 20]) await ask({}, minutes, '203.0.113.7');
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM waitlist_requests WHERE has_mail AND ip_hash IN
         (SELECT ip_hash FROM waitlist_requests GROUP BY ip_hash HAVING count(*) = 5)`,
    );
    expect(rows[0].n).toBe(3);
  });

  it('can be taken back from any email, and after the switch is off again', async () => {
    await ask();
    const token = linkIn(await deliver(), 'leave');
    set('INVITE_REQUESTS_ENABLED', undefined);
    await askToLeave({ email: EMAIL }, { ip: null, now: at(5) });
    const again = await deliver(5);
    expect(again.subject).toMatch(/invite/i);
    expect(linkIn(again, 'leave')).toBe(token);
    expect(await leaveWaitlist(token)).toBe(true);
    expect(await count('waitlist_entries')).toBe(0);
  });
});

describe('letting people in while Rolish is private', () => {
  it('tells only those who can sign in', async () => {
    for (const email of ['in@example.test', 'out@example.test']) {
      await ask({ email });
      await confirmEntry(linkIn(await deliver(), 'confirm'), { now: at(1) });
    }
    set('INVITED_EMAILS', 'in@example.test');
    expect((await listWaitlist()).toInvite.candidate).toBe(1);
    expect(await inviteFromWaitlist({ kind: 'candidate', count: 10 }, { now: at(2) })).toBe(1);
    expect(await deliver(2)).toMatchObject({ to: 'in@example.test' });
    set('INVITED_EMAILS', 'everyone');
    expect((await listWaitlist()).toInvite.candidate).toBe(1);
  });
});

it('says plainly what happens to the address, and names a contact only when there is one', () => {
  const words = (mail: string | undefined) => {
    set('PRIVACY_CONTACT_EMAIL', mail);
    return inviteNotice();
  };
  const without = words(undefined);
  expect(JSON.stringify(without)).not.toMatch(/not set|[{}]\w+[{}]|—/);
  expect(without.version).toMatch(/^invite-\d{4}-\d\d-\d\d\.[0-9a-f]{12}$/);
  const named = words('a@b.example');
  expect(JSON.stringify(named)).toContain('a@b.example');
  expect(named.version).not.toBe(without.version);
});
