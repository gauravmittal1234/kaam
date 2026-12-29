import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { recomputeMatchesForUser, setMatchState } from '@/modules/matching';
import { savePreferences, saveProfile } from '@/modules/profile';
import { NoticeInDoubt, type Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';
import {
  getPicksChoice,
  getTodaysPicks,
  readStopLink,
  runMorningPicks,
  setPicksOn,
  stopByLink,
} from './index';

/** Monday 28 December 2026, at a time on a clock in India. */
const at = (time: string, day = 28) => new Date(`2026-12-${day}T${time}:00+05:30`);
const EVENING_BEFORE = at('20:00', 27);

const PREFERENCES = {
  roleTitles: ['Senior Product Manager'],
  locations: ['Bengaluru'],
  isOpenToRemote: false,
  industries: [],
  fundingStages: [],
  companySizes: [],
  noticePeriodDays: null,
  minimumPayInr: 3_000_000,
  currentPayInr: null,
};

let asha: number;
let company: number;
let sent: Notice[];

const role = (title: string, postedAt = at('01:00', 27), more: object = {}) =>
  addOpenRole({ companyId: company, title, postedAt, ...more });
const recompute = () => recomputeMatchesForUser(asha, { explain: false });
const titles = async (now: Date) =>
  (await getTodaysPicks(asha, { now })).map(({ item }) => item.title);

beforeEach(async () => {
  await resetDatabase();
  sent = [];
  overridePorts({ notify: { send: async (notice) => void sent.push(notice) } });
  asha = await createTestUser('asha');
  company = await addCompany('Lantern Freight (fictional)');
  await saveProfile(
    asha,
    { fullName: 'Asha Sample', headline: 'Senior Product Manager', skills: [{ name: 'SQL' }] },
    {},
  );
  await savePreferences(asha, PREFERENCES);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('the morning email', () => {
  it('goes to nobody who has not asked for it', async () => {
    await role('Senior Product Manager, Checkout');
    await recompute();
    expect(await runMorningPicks({ now: at('08:05') })).toEqual({ picked: 0, sent: 0 });
    await setPicksOn(asha, false, { now: EVENING_BEFORE });
    await runMorningPicks({ now: at('08:05') });
    expect(sent).toEqual([]);
    expect(await getPicksChoice(asha)).toMatchObject({ isOn: false, isAnswered: true });
  });

  it('has up to three new jobs, each with one reason and a link, and matches the app', async () => {
    for (const part of ['Checkout', 'Billing', 'Search', 'Growth'])
      await role(`Senior Product Manager, ${part}`, undefined, {
        pay: { min: 4_000_000, max: 5_000_000 },
      });
    await recompute();
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    expect(await runMorningPicks({ now: at('08:05') })).toEqual({ picked: 1, sent: 1 });
    const [notice] = sent;
    expect(notice).toMatchObject({ channel: 'email', to: 'asha@example.test' });
    expect(notice!.subject).toBe('Rolish: 3 new jobs for you this morning');
    expect(notice!.body.match(/\/matches\/\d+/g)).toHaveLength(3);
    expect(notice!.body.match(/^Why: The title is close to/gm)).toHaveLength(3);
    // Neither their name nor anything about their minimum pay.
    expect(notice!.body).not.toMatch(/Asha|minimum|@/);
    const shown = await titles(at('10:00'));
    expect(shown).toHaveLength(3);
    for (const title of shown) expect(notice!.body).toContain(title);
  });

  it('gives the reason as it is now, in the app and the email, and drops what no longer fits', async () => {
    const checkout = await role('Senior Product Manager, Checkout');
    const risk = await role('Senior Product Manager, Risk', undefined, { city: 'Pune' });
    await getPool().query(`UPDATE roles SET description_text = 'Work in SQL and Figma.'`);
    await savePreferences(asha, { ...PREFERENCES, locations: ['Bengaluru', 'Pune'] });
    await recompute();
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    await runMorningPicks({ now: at('08:05') });
    expect(sent[0]!.body).toContain('Why: Mentions 1 of your skills: SQL.');
    const reasons = async () =>
      new Map(
        (await getTodaysPicks(asha, { now: at('10:00') })).map(({ item, reason }) => [
          item.roleId,
          reason,
        ]),
      );
    expect([...(await reasons()).keys()].sort()).toEqual([checkout, risk].sort());

    // What was written down that morning is not what is shown.
    await getPool().query(`UPDATE morning_picks SET reason = 'You have 3 of the skills.'`);
    await saveProfile(
      asha,
      {
        fullName: 'Asha Sample',
        headline: 'Senior Product Manager',
        skills: [{ name: 'SQL' }, { name: 'Figma' }],
      },
      {},
    );
    await savePreferences(asha, PREFERENCES);
    await recompute();
    expect(await reasons()).toEqual(
      new Map([[checkout, 'Mentions 2 of your skills: SQL, Figma.']]),
    );
  });

  it('keeps the best fits first, also when the address of another is already known', async () => {
    await role('Senior Product Manager, Checkout');
    const reachable = await addCompany('Harbourline (fictional)');
    await getPool().query(
      `UPDATE companies SET website_domain = 'harbourline.example' WHERE id = $1`,
      [reachable],
    );
    await getPool().query(
      `INSERT INTO company_research_pages (company_id, url, kind, text, contact_emails, fetched_at)
       VALUES ($1, 'https://harbourline.example/careers', 'careers', 'x', '{careers@harbourline.example}', now())`,
      [reachable],
    );
    // Older, so it would come second on the score and the date alone.
    await addOpenRole({
      companyId: reachable,
      title: 'Senior Product Manager, Freight',
      postedAt: at('01:00', 26),
    });
    await recompute();
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    await runMorningPicks({ now: at('08:05') });
    expect(await titles(at('10:00'))).toEqual([
      'Senior Product Manager, Checkout',
      'Senior Product Manager, Freight',
    ]);
  });

  it('keeps the best fit first when its email has to wait, and says from when', async () => {
    const billing = await role('Senior Product Manager, Billing');
    const other = await addCompany('Harbourline (fictional)');
    await addOpenRole({
      companyId: other,
      title: 'Senior Product Manager, Freight',
      postedAt: at('01:00', 26),
    });
    await getPool().query(`UPDATE companies SET website_domain = 'lantern.example' WHERE id = $1`, [
      company,
    ]);
    await getPool().query(
      `INSERT INTO company_research_pages (company_id, url, kind, text, contact_emails, fetched_at)
       VALUES ($1, 'https://lantern.example/careers', 'careers', 'x', '{careers@lantern.example}', now())`,
      [company],
    );
    await recompute();
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    // The inbox had its pitch: the next can go days later.
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO pitches (user_id, role_id, company_id) VALUES ($1, $2, $3) RETURNING id`,
      [asha, billing, company],
    );
    await getPool().query(
      `INSERT INTO outreach_messages (pitch_id, user_id, kind, step, status, to_email, subject, body,
         approved_at, approved_hash, sent_at, provider_message_id, provider_thread_id)
       VALUES ($1, $2, 'first', 0, 'sent', 'careers@lantern.example', 's', 'b', $3, repeat('a', 64),
         $3, 'm', 't')`,
      [rows[0]!.id, asha, EVENING_BEFORE],
    );
    const checkout = await role('Senior Product Manager, Checkout');
    await recompute();
    await runMorningPicks({ now: at('08:05') });
    expect(await titles(at('10:00'))).toEqual([
      'Senior Product Manager, Checkout',
      'Senior Product Manager, Freight',
    ]);
    const [first, second] = sent[0]!.body.split('\n\n').slice(1);
    expect(first).toMatch(new RegExp(`Email can go from \\d+ Jan\\n.*/matches/${checkout}$`));
    expect(second).not.toContain('Email can go');
  });

  it('goes once a day, however often the worker runs or two run at once', async () => {
    await role('Senior Product Manager, Checkout');
    await recompute();
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    await Promise.all([1, 2, 3].map(() => runMorningPicks({ now: at('08:05') })));
    // Something new later the same morning waits for the next.
    await role('Senior Product Manager, Billing');
    await recompute();
    await runMorningPicks({ now: at('09:00') });
    expect(sent).toHaveLength(1);
    await runMorningPicks({ now: at('08:00', 29) });
    expect(sent).toHaveLength(2);
    expect(sent[1]!.body).toContain('Billing');
    expect(sent[1]!.body).not.toContain('Checkout');
    // Nothing new: no email.
    await runMorningPicks({ now: at('08:00', 30) });
    expect(sent).toHaveLength(2);
  });

  it('drops a pick once it was sent, applied with or answered, and keeps a draft', async () => {
    const checkout = await role('Senior Product Manager, Checkout');
    const billing = await role('Senior Product Manager, Billing');
    await recompute();
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    await runMorningPicks({ now: at('08:05') });
    const pitch = (roleId: number, sentOn: string | null) =>
      getPool().query(
        `INSERT INTO pitches (user_id, role_id, company_id, status, stage, self_sent_on,
           self_sent_via, self_sent_stage)
         VALUES ($1, $2, $3, 'needs_review', 'done', $4::date,
           CASE WHEN $4::date IS NULL THEN NULL ELSE 'linkedin' END,
           CASE WHEN $4::date IS NULL THEN NULL ELSE 'not_a_fit' END)`,
        [asha, roleId, company, sentOn],
      );
    await pitch(checkout, '2026-12-28');
    await pitch(billing, null);
    expect(await titles(at('10:00'))).toEqual(['Senior Product Manager, Billing']);
  });

  it('leaves out old, saved, dismissed, closed, pitched and repeated jobs', async () => {
    await role('Senior Product Manager, Old', at('08:00', 10));
    const saved = await role('Senior Product Manager, Saved');
    const dismissed = await role('Senior Product Manager, Dismissed');
    const closed = await role('Senior Product Manager, Closed');
    const pitched = await role('Senior Product Manager, Pitched');
    await role('Senior  product manager, pitched');
    await role('Head of Legal');
    await recompute();
    await setMatchState(asha, saved, 'saved');
    await setMatchState(asha, dismissed, 'dismissed');
    await getPool().query('UPDATE roles SET closed_at = now() WHERE id = $1', [closed]);
    await getPool().query(
      `INSERT INTO pitches (user_id, role_id, company_id, deleted_at) VALUES ($1, $2, $3, now())`,
      [asha, pitched, company],
    );
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    await runMorningPicks({ now: at('08:05') });
    expect(sent).toEqual([]);
    expect(await titles(at('08:10'))).toEqual([]);
  });

  it('leaves out a company that Rolish has not reviewed', async () => {
    await role('Senior Product Manager, Checkout');
    await recompute();
    await getPool().query('UPDATE companies SET created_by_user_id = $1', [
      await createTestUser('hira', 'hiring'),
    ]);
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    await runMorningPicks({ now: at('08:05') });
    expect(sent).toEqual([]);
  });

  it('comes on weekday mornings only, and not on the morning it was turned on', async () => {
    await role('Senior Product Manager, Checkout', at('01:00', 26));
    await recompute();
    await setPicksOn(asha, true, { now: at('07:00', 26) });
    // Saturday, Sunday, before eight and after noon.
    for (const now of [at('08:05', 26), at('08:05', 27), at('07:59'), at('12:00')])
      expect(await runMorningPicks({ now })).toEqual({ picked: 0, sent: 0 });
    await setPicksOn(asha, false, { now: at('07:00') });
    expect((await setPicksOn(asha, true, { now: at('09:00') })).startsOn).toBe('Tue 29 Dec 2026');
    await runMorningPicks({ now: at('09:05') });
    expect(sent).toEqual([]);
    await runMorningPicks({ now: at('08:05', 29) });
    expect(sent).toHaveLength(1);
    expect((await getPicksChoice(asha, { now: at('08:06', 29) })).startsOn).toBeNull();
  });

  it('tries again when it surely did not go out, and never when it may have', async () => {
    await role('Senior Product Manager, Checkout');
    await recompute();
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    let calls = 0;
    const failWith = (error: Error) =>
      overridePorts({
        notify: {
          send: async () => {
            calls += 1;
            throw error;
          },
        },
      });
    failWith(new Error('refused'));
    expect(await runMorningPicks({ now: at('08:05') })).toMatchObject({ sent: 0 });
    failWith(new NoticeInDoubt('no answer'));
    await runMorningPicks({ now: at('08:10') });
    await runMorningPicks({ now: at('08:15') });
    expect(calls).toBe(2);
  });

  it('stops by the link in the email, which holds nothing about the person', async () => {
    await role('Senior Product Manager, Checkout');
    await recompute();
    await setPicksOn(asha, true, { now: EVENING_BEFORE });
    await runMorningPicks({ now: at('08:05') });
    const token = /\/stop-picks\/([\w-]{43})$/.exec(sent[0]!.body)![1]!;
    expect(await readStopLink(token)).toBe('on');
    expect(await stopByLink('x'.repeat(43))).toBe(false);
    expect(await readStopLink('not a token')).toBe('dead');
    expect(await stopByLink(token)).toBe(true);
    expect(await readStopLink(token)).toBe('off');
    expect(await getPicksChoice(asha)).toMatchObject({ isOn: false });
    // The link in an old email still works after turning it on again.
    await setPicksOn(asha, true, { now: at('09:00') });
    expect(await readStopLink(token)).toBe('on');
  });
});
