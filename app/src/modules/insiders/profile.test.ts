import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addHiringUser, addVerifiedHiringUser, captureNotices, codeIn } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import { getConfig } from '@/lib/config';
import { listInsiders } from './browse';
import {
  confirmInsiderWorkCode,
  getOwnInsider,
  requestInsiderWorkCode,
  saveAvailability,
  saveInsiderProfile,
  setPaused,
  stopBeingInsider,
} from './profile';
import {
  addCompany,
  addInsider,
  ALL_TERMS,
  book,
  hours,
  makeInsiderWorld,
  NOW,
  PROFILE,
  rejection,
  sessionRow,
} from './testing';
import { runInsiderUpkeep } from './upkeep';

const WORK = 'ira.w@tidewater.example';
let ira: number;
let notices: Notice[];

beforeEach(async () => {
  await resetDatabase();
  await addCompany('Tidewater Pay', 'tidewater');
  ira = await createTestUser('ira');
  notices = captureNotices();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const save = (over: object = {}) => saveInsiderProfile(ira, { ...PROFILE, ...over }, { now: NOW });
const ask = (email = WORK, now = NOW) => requestInsiderWorkCode(ira, email, { ip: null, now });
const seenBy = async (viewer: number, now = NOW) =>
  (await listInsiders(viewer, {}, { now })).insiders.map((item) => item.firstName);

describe('becoming an insider', () => {
  it('needs every statement agreed to, one by one', async () => {
    for (const term of Object.keys(ALL_TERMS)) {
      const refused = await rejection(save({ terms: { ...ALL_TERMS, [term]: false } }));
      expect(refused.code, term).toBe('validation');
    }
    expect(await getOwnInsider(ira, { now: NOW })).toBeNull();
    await save();
    expect(await getOwnInsider(ira, { now: NOW })).toMatchObject({
      firstName: 'Ira',
      state: 'needs_check',
    });
  });

  it.each([
    ['a full name', { firstName: 'Ira Surname' }],
    ['no topic', { topics: [] }],
    ['a made-up topic', { topics: ['referral'] }],
    ['a length Rolish does not sell', { sessionMinutes: [30] }],
    ['a link in the text', { about: 'Pay me at https://pay.example/ira' }],
    ['an address in the text', { about: 'Write to ira@mail.example' }],
    ['a phone number in the text', { about: 'WhatsApp 98765 43210 first' }],
  ])('refuses %s', async (_name, over) => {
    expect((await rejection(save(over))).code).toBe('validation');
  });

  it('is listed only once the work email is checked and hours are given', async () => {
    const asha = await createTestUser('asha');
    await save();
    await saveAvailability(
      ira,
      { weekly: [{ weekday: 2, startMinute: 1080, endMinute: 1200 }], changes: [] },
      { now: NOW },
    );
    expect(await seenBy(asha)).toEqual([]);
    await ask();
    await confirmInsiderWorkCode(ira, codeIn(notices.at(-1)), { now: NOW });
    expect(await seenBy(asha)).toEqual(['Ira']);
    await setPaused(ira, true);
    expect(await seenBy(asha)).toEqual([]);
    await setPaused(ira, false);
    expect(await seenBy(asha)).toEqual(['Ira']);
  });
});

describe('the work-email check', () => {
  beforeEach(() => save());

  it('sends the code to the work address in words that give nothing away, and keeps no address', async () => {
    await ask();
    expect(notices[0]?.to).toBe(WORK);
    // The employer can read this message.
    expect(`${notices[0]?.subject} ${notices[0]?.body}`).not.toMatch(/insider|session|paid|book/i);
    await confirmInsiderWorkCode(ira, codeIn(notices[0]), { now: NOW });
    const { rows } = await getPool().query('SELECT * FROM insider_profiles');
    expect(JSON.stringify(rows)).not.toContain('ira.w');
    // Nothing on the account itself changes: they are not a hiring user.
    const { rows: users } = await getPool().query(
      'SELECT company_id, is_work_email_verified FROM users WHERE id = $1',
      [ira],
    );
    expect(users[0]).toEqual({ company_id: null, is_work_email_verified: false });
    // The address in the code's own row is blanked after a day.
    await runInsiderUpkeep({ now: hours(25) });
    const { rows: codes } = await getPool().query('SELECT * FROM work_email_codes');
    expect(JSON.stringify(codes)).not.toContain('ira.w');
  });

  it('refuses personal addresses, unknown companies and wrong codes', async () => {
    expect((await rejection(ask('ira@gmail.com'))).message).toMatch(/work email/i);
    expect((await rejection(ask('ira@nowhere.example'))).message).toMatch(/do not know/i);
    await ask();
    const code = codeIn(notices[0]);
    const wrong = code === '00000000' ? '00000001' : '00000000';
    expect((await rejection(confirmInsiderWorkCode(ira, wrong, { now: NOW }))).code).toBe(
      'validation',
    );
    // The wrong try was counted.
    const { rows } = await getPool().query('SELECT attempt_count FROM work_email_codes');
    expect(rows[0]).toEqual({ attempt_count: 1 });
    // Someone else cannot use the code.
    const other = await createTestUser('other');
    await saveInsiderProfile(other, PROFILE, { now: NOW });
    expect((await rejection(confirmInsiderWorkCode(other, code, { now: NOW }))).code).toBe(
      'validation',
    );
  });

  it('refuses a company that no person at Rolish has reviewed', async () => {
    await addVerifiedHiringUser('meera', 'meera@harbourline.example', {
      companyName: 'Harbourline (fictional)',
      now: NOW,
    });
    expect((await rejection(ask('ira@harbourline.example'))).message).toMatch(/do not know/i);
  });

  it('refuses government and public sector employers', async () => {
    await getPool().query(
      `INSERT INTO companies (name, website_domain) VALUES
        ('An Office (fictional)', 'office.gov.in'), ('Ministry of Examples', 'moe.example')`,
    );
    for (const email of ['ira@office.gov.in', 'ira@moe.example', 'ira@unknown.nic.in']) {
      expect((await rejection(ask(email))).message, email).toMatch(/government/i);
    }
    expect(notices).toEqual([]);
  });

  it('refuses someone whose sign-in address is their employer’s: notices would go there', async () => {
    await getPool().query('UPDATE users SET email = $2 WHERE id = $1', [
      ira,
      'ira@mail.tidewater.example',
    ]);
    expect((await rejection(ask())).message).toMatch(/sign-in|sign in/i);
  });

  it('proves one insider per address, and tells neither the asker nor the mailbox that one is taken', async () => {
    await ask('free@tidewater.example');
    const words = (notice: Notice | undefined) =>
      `${notice?.subject}\n${notice?.body}`.replace(/\d{4} \d{4}/, 'CODE');
    const free = words(notices[0]);
    expect(await getOwnInsider(ira, { now: NOW })).toMatchObject({ isCodePending: true });
    await addInsider('first', WORK);
    const hiring = await addVerifiedHiringUser('priya', 'priya@tidewater.example', { now: NOW });
    expect(hiring.companyId).toBeGreaterThan(0);
    for (const taken of [WORK, 'priya@tidewater.example']) {
      notices = captureNotices();
      await ask(taken);
      expect(notices).toHaveLength(1);
      // Someone who can read staff mail learns nothing from it, and nor does the screen tell.
      expect(codeIn(notices[0]), taken).not.toBe('');
      expect(words(notices[0]), taken).toBe(free);
      expect(await getOwnInsider(ira, { now: NOW }), taken).toMatchObject({ isCodePending: true });
      // The code does not work, and is refused in the words any wrong code gets.
      const refused = await rejection(
        confirmInsiderWorkCode(ira, codeIn(notices[0]), { now: NOW }),
      );
      expect(refused.message).toBe(
        'That code is not right or has expired. Check it, or ask for a new one.',
      );
    }
    expect(await getOwnInsider(ira, { now: NOW })).toMatchObject({ state: 'needs_check' });
    expect(await getOwnInsider(ira, { now: hours(1) })).toMatchObject({ isCodePending: false });
  });

  it('an address taken after its code was sent is refused in the same words', async () => {
    await ask();
    const code = codeIn(notices[0]);
    await addInsider('first', WORK);
    expect((await rejection(confirmInsiderWorkCode(ira, code, { now: NOW }))).message).toBe(
      'That code is not right or has expired. Check it, or ask for a new one.',
    );
  });

  it('is asked for again two weeks before it ends, once, without naming the employer', async () => {
    const { userId } = await addInsider('dev', 'dev@tidewater.example');
    const day = (n: number) => hours(24 * n);
    notices = captureNotices();
    await runInsiderUpkeep({ now: day(75) });
    expect(notices).toEqual([]);
    await Promise.all([runInsiderUpkeep({ now: day(76) }), runInsiderUpkeep({ now: day(76) })]);
    await runInsiderUpkeep({ now: day(77) });
    expect(notices).toHaveLength(1);
    expect(notices[0]?.to).toMatch(/^dev.*@example\.test$/);
    expect(notices[0]?.body).toContain('27 Mar');
    expect(notices[0]?.body).toContain(`${getConfig().appUrl}/insiders/offer`);
    expect(`${notices[0]?.subject} ${notices[0]?.body}`).not.toMatch(/tidewater/i);

    // Renewed early, the 90 days start again, and so does the notice.
    await requestInsiderWorkCode(userId, 'dev@tidewater.example', { ip: null, now: day(80) });
    await confirmInsiderWorkCode(userId, codeIn(notices.at(-1)), { now: day(80) });
    const asha = await createTestUser('asha');
    expect(await seenBy(asha, day(169))).toEqual(['Ira']);
    notices = captureNotices();
    await runInsiderUpkeep({ now: day(100) });
    expect(notices).toEqual([]);
    await runInsiderUpkeep({ now: day(156) });
    expect(notices).toHaveLength(1);
  });

  it('can be moved to a new employer without stopping, and bookings stay', async () => {
    await resetDatabase();
    const newCompany = await addCompany('Harbourline', 'harbourline');
    const world = await makeInsiderWorld();
    const sessionId = await book(world, world.asha);
    notices = captureNotices();
    await requestInsiderWorkCode(world.ira, 'ira@harbourline.example', { ip: null, now: NOW });
    // Until the new address is confirmed, the old check stands.
    expect(await getOwnInsider(world.ira, { now: NOW })).toMatchObject({ state: 'listed' });
    await confirmInsiderWorkCode(world.ira, codeIn(notices[0]), { now: NOW });
    expect(await getOwnInsider(world.ira, { now: NOW })).toMatchObject({
      state: 'listed',
      companyName: 'Harbourline (fictional)',
    });
    expect(await sessionRow(sessionId)).toMatchObject({ status: 'confirmed' });
    expect((await sessionRow(sessionId)).company_id).not.toBe(newCompany);
  });

  it('ends when the same address later starts acting for the company as a hiring user', async () => {
    await ask();
    await confirmInsiderWorkCode(ira, codeIn(notices[0]), { now: NOW });
    await addVerifiedHiringUser('ira.hiring', WORK, { now: NOW });
    await runInsiderUpkeep({ now: hours(1) });
    expect(await getOwnInsider(ira, { now: hours(1) })).toMatchObject({ state: 'needs_check' });
  });

  it('lapses after 90 days and comes back when checked again', async () => {
    const { userId } = await addInsider('dev', 'dev@tidewater.example');
    const asha = await createTestUser('asha');
    const later = hours(24 * 90 + 1);
    expect(await seenBy(asha, hours(24 * 89))).toEqual(['Ira']);
    expect(await seenBy(asha, later)).toEqual([]);
    expect(await getOwnInsider(userId, { now: later })).toMatchObject({ state: 'needs_check' });
    notices = captureNotices();
    await requestInsiderWorkCode(userId, 'dev@tidewater.example', { ip: null, now: later });
    await confirmInsiderWorkCode(userId, codeIn(notices[0]), { now: later });
    expect(await seenBy(asha, later)).toEqual(['Ira']);
  });
});

describe('hours', () => {
  beforeEach(() => save());
  const set = (weekly: unknown, changes: unknown = []) =>
    saveAvailability(ira, { weekly, changes }, { now: NOW });

  it.each([
    ['an end before the start', [{ weekday: 1, startMinute: 600, endMinute: 600 }], []],
    ['a day that does not exist', [{ weekday: 8, startMinute: 600, endMinute: 660 }], []],
    ['times off the half hour', [{ weekday: 1, startMinute: 610, endMinute: 660 }], []],
    ['past midnight', [{ weekday: 1, startMinute: 1380, endMinute: 1470 }], []],
    [
      'a date that does not exist',
      [],
      [{ onDate: '2027-02-29', isAvailable: true, startMinute: 600, endMinute: 660 }],
    ],
  ])('refuse %s', async (_name, weekly, changes) => {
    expect((await rejection(set(weekly, changes))).code).toBe('validation');
  });

  it('are replaced as a set, and past changes are dropped', async () => {
    await set([{ weekday: 1, startMinute: 600, endMinute: 660 }]);
    await set(
      [{ weekday: 2, startMinute: 600, endMinute: 660 }],
      [
        { onDate: '2026-12-26', isAvailable: false, startMinute: 0, endMinute: 1440 },
        { onDate: '2026-12-27', isAvailable: false, startMinute: 0, endMinute: 1440 },
      ],
    );
    const own = await getOwnInsider(ira, { now: NOW });
    expect(own?.weekly.map((row) => row.weekday)).toEqual([2]);
    expect(own?.changes.map((row) => row.onDate)).toEqual(['2026-12-27']);
  });
});

describe('stopping', () => {
  it('cancels what is booked with a full refund, hides the profile, and lets them come back', async () => {
    await resetDatabase();
    const world = await makeInsiderWorld();
    const sessionId = await book(world, world.asha);
    await stopBeingInsider(world.ira, { now: hours(1) });
    expect(await sessionRow(sessionId)).toMatchObject({
      status: 'cancelled',
      cancelled_by: 'insider',
    });
    expect(await getOwnInsider(world.ira, { now: hours(1) })).toBeNull();
    expect(await seenBy(world.asha, hours(1))).toEqual([]);
    await saveInsiderProfile(world.ira, PROFILE, { now: hours(2) });
    expect(await getOwnInsider(world.ira, { now: hours(2) })).toMatchObject({
      insiderId: world.insiderId,
      state: 'needs_check',
    });
  });
});

it('a hiring account cannot become an insider', async () => {
  const hiring = await addHiringUser('hira');
  expect((await rejection(saveInsiderProfile(hiring.id, PROFILE, { now: NOW }))).code).toBe(
    'forbidden',
  );
});
