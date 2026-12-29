import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import type { AppError } from '@/lib/errors';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import {
  askToLeave,
  confirmEntry,
  currentNotice,
  deleteWaitlistByEmail,
  deleteWaitlistEntry,
  exportWaitlist,
  inviteFromWaitlist,
  joinWaitlist,
  leaveWaitlist,
  listWaitlist,
  readConfirmLink,
  readLeaveLink,
  runWaitlistUpkeep,
  sendWaitlistMail,
  waitlistQueue,
  WAITLIST_MAIL_JOB,
} from './index';

const NOW = new Date('2026-12-27T06:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const HOURS = 60;
const DAYS = 24 * HOURS;
const asha = () => ({
  as: 'candidate',
  name: 'Asha Sample',
  email: 'Asha@Example.Test',
  role: 'Product Manager',
  agree: 'yes',
  notice: currentNotice().version,
});

let notices: Notice[];
const join = (over: object = {}, minutes = 0, ip: string | null = null) =>
  joinWaitlist({ ...asha(), ...over }, { ip, now: at(minutes) });
/** What the worker does: every waiting mail job, once. */
async function deliver(minutes = 0): Promise<void> {
  const { rows } = await getPool().query<{ id: number; payload: Record<string, unknown> }>(
    `SELECT id, payload FROM jobs WHERE kind = $1 AND status = 'queued' ORDER BY id`,
    [WAITLIST_MAIL_JOB],
  );
  for (const job of rows) {
    await sendWaitlistMail(job.payload, { now: at(minutes) });
    await getPool().query(`DELETE FROM jobs WHERE id = $1`, [job.id]);
  }
}
const linkIn = (notice: Notice | undefined, what: 'confirm' | 'leave') =>
  new RegExp(`/waitlist/${what}/([\\w-]{43})\\b`).exec(notice?.body ?? '')?.[1] ?? '';
const rows = async () =>
  (await getPool().query('SELECT * FROM waitlist_entries ORDER BY id')).rows as Record<
    string,
    unknown
  >[];
async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return (error as AppError).code;
  }
  return 'no error';
}
async function joinAndConfirm(over: object = {}, minutes = 0): Promise<Notice> {
  await join(over, minutes);
  await deliver(minutes);
  const mail = notices.at(-1) as Notice;
  await confirmEntry(linkIn(mail, 'confirm'), { now: at(minutes + 1) });
  return mail;
}

beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('joining', () => {
  it('stores the entry unconfirmed, with the evidence of consent, and mails one link', async () => {
    await join();
    await deliver();
    expect(await rows()).toMatchObject([
      {
        email: 'asha@example.test',
        name: 'Asha Sample',
        kind: 'candidate',
        wanted: 'Product Manager',
        notice_version: currentNotice().version,
        consented_at: NOW,
        confirmed_at: null,
      },
    ]);
    expect(notices.map((notice) => notice.to)).toEqual(['asha@example.test']);
    expect(linkIn(notices[0], 'confirm')).not.toBe('');
    expect(linkIn(notices[0], 'leave')).not.toBe('');
    // A name typed by a stranger is not repeated to the owner of the address.
    expect(notices[0]?.body).not.toContain('Asha');
  });

  it('keeps neither token, nor the address of the caller, in the database', async () => {
    await join({}, 0, '203.0.113.9');
    await deliver();
    const { rows: all } = await getPool().query(
      `SELECT (SELECT json_agg(e) FROM waitlist_entries e) AS e,
              (SELECT json_agg(r) FROM waitlist_requests r) AS r,
              (SELECT json_agg(j) FROM jobs j) AS j`,
    );
    const stored = JSON.stringify(all);
    for (const what of ['confirm', 'leave'] as const) {
      expect(stored).not.toContain(linkIn(notices[0], what));
    }
    expect(stored).not.toContain('203.0.113.9');
    expect(JSON.stringify(all[0].r)).not.toContain('example.test');
  });

  it('needs the box ticked, the current notice, a name, a real address and a known kind', async () => {
    for (const bad of [
      { agree: undefined },
      { agree: '' },
      { agree: 'no' },
      { notice: 'draft-2020-01-01.000000000000' },
      { name: ' ' },
      { name: 'x'.repeat(121) },
      { email: 'nonsense' },
      { as: 'staff' },
      { role: 'x'.repeat(121) },
    ]) {
      expect(await refusal(join(bad)), JSON.stringify(bad)).toBe('validation');
    }
    expect(await rows()).toEqual([]);
  });

  it('answers a robot that filled the hidden field as if all was well, and keeps nothing', async () => {
    expect(await join({ website: 'https://spam.example' })).toEqual(
      await join({ email: 'b@example.test' }),
    );
    expect((await rows()).map((row) => row.email)).toEqual(['b@example.test']);
  });
});

describe('an address that is already here', () => {
  it('gets the same answer, and the same work is done for it', async () => {
    const jobs = async () =>
      (await getPool().query('SELECT kind, payload FROM jobs ORDER BY id')).rows.map((job) => ({
        kind: job.kind,
        keys: Object.keys(job.payload),
      }));
    const first = await join();
    const forNew = await jobs();
    await deliver();
    await confirmEntry(linkIn(notices[0], 'confirm'), { now: at(1) });
    expect(await join({}, 5)).toEqual(first);
    expect(await jobs()).toEqual(forNew);
  });

  it('once confirmed, cannot be changed by whoever types it again; its owner is told', async () => {
    await joinAndConfirm();
    const details = async () => (await rows()).map((row) => ({ ...row, updated_at: null }));
    const before = await details();
    await join({ name: 'Mallory', as: 'hiring', role: 'Evil' }, 60);
    await deliver(60);
    expect(await details()).toEqual(before);
    expect(notices).toHaveLength(2);
    expect(notices[1]?.body).toMatch(/already on the list/);
    expect(linkIn(notices[1], 'confirm')).toBe('');
    // The first mail's way out still works, beside the new one.
    expect(linkIn(notices[1], 'leave')).toBe(linkIn(notices[0], 'leave'));
  });

  it('while unconfirmed, takes the newest details and only the newest link', async () => {
    await join();
    await deliver();
    await join({ role: 'Head of Product' }, 2);
    await deliver(2);
    expect((await rows()).map((row) => row.wanted)).toEqual(['Head of Product']);
    expect(await confirmEntry(linkIn(notices[0], 'confirm'), { now: at(3) })).toBe(false);
    expect(await confirmEntry(linkIn(notices[1], 'confirm'), { now: at(3) })).toBe(true);
  });
});

describe('limits', () => {
  it('sends one address at most one email a minute and three a day, and says nothing about it', async () => {
    const answers = [];
    for (const minute of [0, 0.5, 2, 4, 6, 8]) {
      answers.push(await join({}, minute));
      await deliver(minute);
    }
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
    expect(notices).toHaveLength(3);
    await join({}, DAYS + 10);
    await deliver(DAYS + 10);
    expect(notices).toHaveLength(4);
  });

  it('refuses one network after ten requests in an hour, whatever address it types', async () => {
    for (let n = 0; n < 10; n += 1) await join({ email: `p${n}@example.test` }, 0, '203.0.113.9');
    expect(await refusal(join({ email: 'p10@example.test' }, 1, '203.0.113.9'))).toBe(
      'rate_limited',
    );
    await join({ email: 'p10@example.test' }, 1, '203.0.113.10');
    await join({ email: 'p11@example.test' }, 61, '203.0.113.9');
  });

  it('stops for everyone when far too many arrive at once', async () => {
    await getPool().query(
      `INSERT INTO waitlist_requests (email_hash, has_mail, created_at)
       SELECT repeat('0', 64), true, $1 FROM generate_series(1, 300)`,
      [NOW],
    );
    expect(await refusal(join({}, 1))).toBe('rate_limited');
  });

  it('keeps half of the room for people whose network is known, also when all ask at once', async () => {
    const all = await Promise.allSettled(
      Array.from({ length: 170 }, (_, n) => join({ email: `s${n}@example.test` })),
    );
    expect(all.filter((one) => one.status === 'fulfilled')).toHaveLength(150);
    await join({}, 1, '203.0.113.9');
  });
});

describe('the link in the email', () => {
  it('changes nothing when it is only opened', async () => {
    await join();
    await deliver();
    const before = await rows();
    expect(await readConfirmLink(linkIn(notices[0], 'confirm'), { now: at(1) })).toEqual({
      state: 'ready',
      isInvite: false,
      name: 'Asha Sample',
      kind: 'candidate',
      wanted: 'Product Manager',
    });
    expect(await readLeaveLink(linkIn(notices[0], 'leave'))).toBe(true);
    expect(await rows()).toEqual(before);
  });

  it('used twice confirms once', async () => {
    const mail = await joinAndConfirm();
    const token = linkIn(mail, 'confirm');
    expect(await confirmEntry(token, { now: at(30) })).toBe(true);
    expect((await rows())[0]?.confirmed_at).toEqual(at(1));
    expect(await readConfirmLink(token, { now: at(30) })).toEqual({
      state: 'confirmed',
      isInvite: false,
    });
  });

  it('stops working after two days', async () => {
    await join();
    await deliver();
    const token = linkIn(notices[0], 'confirm');
    expect(await readConfirmLink(token, { now: at(2 * DAYS) })).toEqual({ state: 'dead' });
    expect(await confirmEntry(token, { now: at(2 * DAYS) })).toBe(false);
  });

  it('for leaving does not confirm, for confirming does not delete, and neither can be guessed', async () => {
    await join();
    await deliver();
    expect(await confirmEntry(linkIn(notices[0], 'leave'), { now: at(1) })).toBe(false);
    expect(await leaveWaitlist(linkIn(notices[0], 'confirm'))).toBe(false);
    for (const made of ['', 'x', 'A'.repeat(43), 'A'.repeat(5000)]) {
      expect(await confirmEntry(made, { now: at(1) })).toBe(false);
      expect(await leaveWaitlist(made)).toBe(false);
    }
    expect(await rows()).toHaveLength(1);
  });
});

describe('leaving', () => {
  it('really deletes the entry; every link to it is dead, also after joining again', async () => {
    const mail = await joinAndConfirm();
    expect(await leaveWaitlist(linkIn(mail, 'leave'))).toBe(true);
    expect(await rows()).toEqual([]);
    expect(await leaveWaitlist(linkIn(mail, 'leave'))).toBe(false);
    await join({}, 60);
    await deliver(60);
    expect(await leaveWaitlist(linkIn(mail, 'leave'))).toBe(false);
    expect(await confirmEntry(linkIn(mail, 'confirm'), { now: at(61) })).toBe(false);
    expect(await rows()).toHaveLength(1);
    // The record says that somebody left, not who.
    const { rows: log } = await getPool().query(`SELECT * FROM audit_logs`);
    expect(JSON.stringify(log)).toContain('waitlist.left');
    expect(JSON.stringify(log)).not.toMatch(/asha|sample/i);
  });

  it('from the site: a link by email, and the same answer for an address that is not here', async () => {
    await joinAndConfirm();
    const here = await askToLeave({ email: 'asha@example.test' }, { ip: null, now: at(10) });
    const notHere = await askToLeave({ email: 'ben@example.test' }, { ip: null, now: at(10) });
    expect(here).toEqual(notHere);
    const { rows: jobs } = await getPool().query('SELECT payload FROM jobs');
    expect(jobs).toHaveLength(2);
    await deliver(10);
    expect(notices).toHaveLength(2);
    expect(notices[1]?.to).toBe('asha@example.test');
    expect(await leaveWaitlist(linkIn(notices[1], 'leave'))).toBe(true);
  });

  const leave = (email: string, minutes: number, ip: string | null = null) =>
    askToLeave({ email }, { ip, now: at(minutes) });

  it('is possible while joining is full', async () => {
    await joinAndConfirm();
    await getPool().query(
      `INSERT INTO waitlist_requests (email_hash, has_mail, created_at)
       SELECT repeat('0', 64), true, $1 FROM generate_series(1, 400)`,
      [at(9)],
    );
    expect(await refusal(join({ email: 'ben@example.test' }, 10))).toBe('rate_limited');
    await leave('asha@example.test', 10);
    await deliver(10);
    expect(notices.at(-1)?.subject).toMatch(/^Leave/);
  });

  it('is possible after a stranger asked for hundreds of others, who then cost nothing', async () => {
    await joinAndConfirm();
    await Promise.all(Array.from({ length: 320 }, (_, n) => leave(`s${n}@example.test`, 9)));
    const kept = async () =>
      (await getPool().query('SELECT 1 FROM waitlist_requests WHERE is_leaving')).rowCount;
    expect(await kept()).toBe(300);
    expect(await leave('asha@example.test', 10)).toEqual(await leave('s999@example.test', 10));
    expect(await kept()).toBe(301);
    await deliver(10);
    expect(notices.at(-1)).toMatchObject({ to: 'asha@example.test' });
    expect(notices.at(-1)?.subject).toMatch(/^Leave/);
    // Joining has its own room.
    await join({ email: 'ben@example.test' }, 10);
  });

  it('has its own limit for one network, and says so in its own words', async () => {
    for (let n = 0; n < 10; n += 1) await join({ email: `p${n}@example.test` }, 0, '203.0.113.9');
    for (let n = 0; n < 10; n += 1) await leave(`p${n}@example.test`, 1, '203.0.113.9');
    await expect(leave('p1@example.test', 2, '203.0.113.9')).rejects.toThrow(
      /link in any email we sent you/,
    );
  });

  it('counts towards the same emails a day for one address', async () => {
    await joinAndConfirm();
    for (const minute of [2, 4, 6, 8]) {
      await askToLeave({ email: 'asha@example.test' }, { ip: null, now: at(minute) });
      await deliver(minute);
    }
    expect(notices).toHaveLength(3);
  });
});

describe('mail', () => {
  it('that failed is written again with a link that works', async () => {
    await join();
    overridePorts({
      notify: {
        send: async () => {
          throw new Error('relay down');
        },
      },
    });
    await expect(deliver()).rejects.toThrow('relay down');
    notices = captureNotices();
    await deliver(1);
    expect(await confirmEntry(linkIn(notices[0], 'confirm'), { now: at(2) })).toBe(true);
  });

  it('is not written for someone who has left, or been deleted, in between', async () => {
    await join();
    await getPool().query('DELETE FROM waitlist_entries');
    await deliver();
    expect(notices).toEqual([]);
  });

  it('points at the app and says who sends it', async () => {
    await join();
    await deliver();
    expect(notices[0]?.body).toContain(`${getConfig().appUrl}/waitlist/confirm/`);
    expect(notices[0]?.body).toMatch(/legal name: not set/);
  });
});

describe('upkeep', () => {
  it('deletes the unconfirmed after two days, the confirmed after a year, and old request records', async () => {
    await joinAndConfirm();
    await join({ email: 'ben@example.test' });
    await runWaitlistUpkeep({ now: at(2 * DAYS - 1) });
    expect(await rows()).toHaveLength(2);
    await runWaitlistUpkeep({ now: at(2 * DAYS) });
    expect((await rows()).map((row) => row.email)).toEqual(['asha@example.test']);
    await runWaitlistUpkeep({ now: at(3 * DAYS) });
    expect((await getPool().query('SELECT id FROM waitlist_requests')).rowCount).toBe(0);
    await runWaitlistUpkeep({ now: at(364 * DAYS) });
    expect(await rows()).toHaveLength(1);
    await runWaitlistUpkeep({ now: at(366 * DAYS) });
    expect(await rows()).toEqual([]);
  });
});

describe('for staff', () => {
  it('lists and queues only the confirmed; of the others there is a number', async () => {
    await joinAndConfirm();
    await join({ email: 'ben@example.test', name: 'Ben Unconfirmed' }, 1);
    const list = await listWaitlist();
    expect(list.confirmed).toBe(1);
    expect(list.unconfirmed).toBe(1);
    expect(list.entries.map((entry) => entry.email)).toEqual(['asha@example.test']);
    expect(JSON.stringify(list)).not.toMatch(/hash|token|ben/i);
    expect(await waitlistQueue.load(NOW)).toHaveLength(1);
  });

  it('exports the confirmed as a table no spreadsheet will run', async () => {
    await joinAndConfirm({ name: '=HYPERLINK("http://x.example")', role: 'A, "quoted" role' });
    await join({ email: 'ben@example.test' });
    const csv = await exportWaitlist();
    expect(csv).toContain(`"'=HYPERLINK(""http://x.example"")"`);
    expect(csv).toContain('"A, ""quoted"" role"');
    expect(csv).not.toContain('ben@example.test');
    expect(csv.trim().split('\r\n')).toHaveLength(2);
    for (const start of ['+1', '-1', '@x', '\t=1', ' =1']) {
      await getPool().query('UPDATE waitlist_entries SET wanted = $1', [start]);
      expect(await exportWaitlist()).toContain(`"'${start}"`);
    }
  });

  it('deletes by number or by address', async () => {
    await joinAndConfirm();
    await joinAndConfirm({ email: 'ben@example.test' });
    const [ben] = (await listWaitlist()).entries;
    await deleteWaitlistEntry(ben!.id);
    expect(await refusal(deleteWaitlistEntry(ben!.id))).toBe('not_found');
    await deleteWaitlistByEmail(' Asha@example.test');
    expect(await refusal(deleteWaitlistByEmail('asha@example.test'))).toBe('not_found');
    expect(await rows()).toEqual([]);
  });
});

describe('letting people in', () => {
  it('tells the first who confirmed, once each, and nobody who did not confirm or is in another group', async () => {
    await joinAndConfirm({ email: 'one@example.test' });
    await joinAndConfirm({ email: 'two@example.test' }, 5);
    await joinAndConfirm({ email: 'team@example.test', as: 'hiring' }, 10);
    await join({ email: 'stranger@example.test' }, 15);
    await deliver(15);
    notices.length = 0;
    expect((await listWaitlist()).toInvite).toEqual({ candidate: 2, hiring: 1, insider: 0 });

    expect(await inviteFromWaitlist({ kind: 'candidate', count: 1 }, { now: at(20) })).toBe(1);
    await deliver(20);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ to: 'one@example.test', subject: 'Rolish is open for you' });
    expect(notices[0]?.body).toContain(`${getConfig().appUrl}/sign-in`);
    // The link in it still deletes the entry.
    expect(await readLeaveLink(linkIn(notices[0], 'leave'))).toBe(true);

    expect(await inviteFromWaitlist({ kind: 'candidate', count: 50 }, { now: at(21) })).toBe(1);
    expect(await inviteFromWaitlist({ kind: 'candidate', count: 50 }, { now: at(22) })).toBe(0);
    await deliver(22);
    expect(notices.map((notice) => notice.to)).toEqual(['one@example.test', 'two@example.test']);
    expect((await listWaitlist()).toInvite).toEqual({ candidate: 0, hiring: 1, insider: 0 });
  });

  it('tells no more than it was asked to when the database thinks the list is short', async () => {
    await joinAndConfirm({ email: 'one@example.test' });
    // Counted at one row, Postgres picks a plan that runs a LIMIT inside the update's own
    // condition once per row, and everyone would be told.
    await getPool().query('ANALYZE waitlist_entries');
    await joinAndConfirm({ email: 'two@example.test' }, 5);
    await joinAndConfirm({ email: 'three@example.test' }, 10);
    expect(await inviteFromWaitlist({ kind: 'candidate', count: 1 }, { now: at(20) })).toBe(1);
  });

  it('sends nothing to someone who left before the email went out', async () => {
    await joinAndConfirm();
    notices.length = 0;
    await inviteFromWaitlist({ kind: 'candidate', count: 5 }, { now: at(5) });
    await deleteWaitlistByEmail('asha@example.test');
    await deliver(6);
    expect(notices).toEqual([]);
  });
});
