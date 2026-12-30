import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/worker/handlers';
import { requestSignInCode, verifySignInCode } from '@/lib/auth/service';
import { createSession, getSessionUser } from '@/lib/auth/sessions';
import { closeDb, getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { getPorts, resetPorts } from '@/ports/registry';
import { setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { resetDatabase } from '@/test/db';
import { captureNotices, codeIn, loadUser } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import {
  addComment,
  createGroup,
  createPost,
  joinOpenGroup,
  reportContent,
} from '@/modules/groups';
import { purgeRemovedContent } from '@/modules/groups/safety';
import { makeWorld } from '@/modules/groups/testing';
import { getPublicPage } from '@/modules/outreach/page';
import { getSession, setMeetingLink, stopBeingInsider, suspendInsider } from '@/modules/insiders';
import { runInsiderUpkeep } from '@/modules/insiders/upkeep';
import { holdSlot, recordCharge } from '@/modules/insiders/booking';
import { book, hours, makeInsiderWorld, NOW, sessionRow, SLOT } from '@/modules/insiders/testing';
import { makeOffer } from '@/modules/offers';
import { setOwnPay } from '@/modules/profile/private-pay';
import { addJob } from '@/modules/reach';
import { eraseClosedAccount, runAccountUpkeep } from './erase';
import { deleteAccount, requestDeletionCode } from './index';

const DAY = 24;
let notices: Notice[];
beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

async function close(userId: number, now = new Date()): Promise<string> {
  const user = await loadUser(userId);
  const seen = captureNotices();
  await requestDeletionCode(user, { now });
  await deleteAccount(user, codeIn(seen.at(-1)), { now });
  notices = seen;
  return user.email;
}
const one = async (text: string, params: unknown[] = []) =>
  (await getPool().query(text, params)).rows[0] as Record<string, unknown>;

/** Every row of every table that holds this text, as "table: row". */
async function rowsWith(words: string[]): Promise<string[]> {
  const { rows: tables } = await getPool().query<{ name: string }>(
    `SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public'`,
  );
  const found: string[] = [];
  for (const { name } of tables) {
    for (const word of words) {
      const { rows } = await getPool().query<{ row: string }>(
        `SELECT t::text AS row FROM ${name} t WHERE t::text ILIKE '%' || $1 || '%'`,
        [word],
      );
      found.push(...rows.map(({ row }) => `${name}: ${row.slice(0, 160)}`));
    }
  }
  return found;
}

describe('the code', () => {
  it('closes only with the code sent to the account, and is not a sign-in code', async () => {
    const user = await loadUser(await createTestUser('asha'));
    const { requestToken } = await requestSignInCode({
      email: user.email,
      accountKind: 'candidate',
      ip: null,
    });
    const signIn = codeIn(notices.at(-1));
    await requestDeletionCode(user);
    const right = codeIn(notices.at(-1));
    expect(notices.at(-1)).toMatchObject({ to: user.email });
    await expect(deleteAccount(user, signIn)).rejects.toThrow(/not right/);
    await expect(
      verifySignInCode({ email: user.email, code: right, requestToken }),
    ).rejects.toThrow();
    expect((await loadUser(user.id)).deletedAt).toBeNull();
    await deleteAccount(user, right);
    expect((await loadUser(user.id)).deletedAt).not.toBeNull();
  });

  it('stops after five wrong tries, after ten minutes, and after three codes', async () => {
    const user = await loadUser(await createTestUser('asha'));
    const now = new Date();
    await requestDeletionCode(user, { now });
    const right = codeIn(notices.at(-1));
    const wrong = right === '11111111' ? '22222222' : '11111111';
    await expect(
      deleteAccount(user, right, { now: new Date(now.getTime() + 11 * 60_000) }),
    ).rejects.toThrow(/expired/);
    for (let n = 0; n < 5; n += 1) {
      await expect(deleteAccount(user, wrong, { now })).rejects.toThrow(/not right/);
    }
    await expect(deleteAccount(user, right, { now })).rejects.toThrow(/not right/);
    await requestDeletionCode(user, { now });
    await requestDeletionCode(user, { now });
    await expect(requestDeletionCode(user, { now })).rejects.toThrow(/Too many/);
    expect((await loadUser(user.id)).deletedAt).toBeNull();
  });

  it('of one person does nothing for another', async () => {
    const asha = await loadUser(await createTestUser('asha'));
    const ben = await loadUser(await createTestUser('ben'));
    await requestDeletionCode(asha);
    await requestDeletionCode(ben);
    const forBen = codeIn(notices.at(-1));
    await expect(deleteAccount(asha, forBen)).rejects.toThrow(/not right/);
  });
});

it('signs the person out everywhere, and lets the address join again as someone new', async () => {
  const id = await createTestUser('asha');
  const { token } = await createSession(id);
  const email = await close(id);
  expect(await getSessionUser(token)).toBeNull();
  expect(notices.at(-1)).toMatchObject({ to: email, subject: 'Your Rolish account is deleted' });
  const { requestToken } = await requestSignInCode({ email, accountKind: 'candidate', ip: null });
  const again = await verifySignInCode({ email, code: codeIn(notices.at(-1)), requestToken });
  expect(again.kind === 'account' && again.user.id).not.toBe(id);
  // The old account's erasing leaves the new one alone.
  await eraseClosedAccount(id);
  expect(await getSessionUser(again.sessionToken)).toMatchObject({ email });
});

it('refuses to erase an account that is open', async () => {
  const id = await createTestUser('asha');
  await expect(eraseClosedAccount(id)).rejects.toThrow(/not closed/);
});

describe('a candidate who pitched, was offered a job and shared in a group', () => {
  let w: ApplicationWorld;
  let name: string;
  beforeEach(async () => {
    w = await setUpApplicationWorld();
    name = String(
      (await one('SELECT full_name AS n FROM candidate_profiles WHERE user_id = $1', [w.asha])).n,
    );
    await getPool().query('UPDATE users SET display_name = $2 WHERE id = $1', [w.asha, name]);
    await setOwnPay(w.asha, { minimumPayInr: 4_200_000, currentPayInr: 3_600_000 });
    await makeOffer(w.priya.actor, w.applicationId, {
      engagement: 'full_time',
      fixedYearly: 4_500_000,
      variableYearly: null,
      joiningBonus: null,
      esopText: '',
      rate: null,
      ratePeriod: null,
      lengthMonths: null,
      startDate: null,
      answerBy: null,
      note: 'Offer for you',
    });
  });

  it('leaves her name, address, words and files nowhere but in the sealed 180-day record', async () => {
    const files = (
      await getPool().query<{ key: string }>(
        'SELECT storage_key AS key FROM resume_files WHERE user_id = $1',
        [w.asha],
      )
    ).rows;
    const page = await one('SELECT page_token AS token FROM pitch_outreach WHERE user_id = $1', [
      w.asha,
    ]);
    expect(await getPublicPage(String(page.token))).not.toBeNull();
    const email = await close(w.asha);
    // Gone from the public at once, before the worker has done anything.
    expect(await getPublicPage(String(page.token))).toBeNull();
    await eraseClosedAccount(w.asha);
    const left = await rowsWith([email, name]);
    expect(left.filter((row) => !row.startsWith('closed_accounts:'))).toEqual([]);
    for (const { key } of files) expect(await getPorts().storage.exists(key)).toBe(false);
    expect(
      await one('SELECT count(*)::int AS n FROM applications WHERE candidate_user_id = $1', [
        w.asha,
      ]),
    ).toEqual({ n: 0 });
    // The team that had made an offer is told, without the name.
    const told = notices.find((n) => /with an offer has left/.test(n.subject));
    expect(told?.body).toMatch(/not answered yet/);
    expect(told?.body).not.toContain(name);
    // The company, its people and its role are as they were.
    expect((await loadUser(w.priya.user.id)).isWorkEmailVerified).toBe(true);
  });

  it('takes away the jobs they added and the companies only they named', async () => {
    await addJob(w.asha, {
      title: 'Lighthouse Keeper',
      company: 'Quietbay Lamps',
      website: 'quietbay.example',
      description: 'Keep the lamp of Quietbay burning through the night, every night.',
    });
    expect(await rowsWith(['quietbay'])).not.toEqual([]);
    await close(w.asha);
    await eraseClosedAccount(w.asha);
    expect(await rowsWith(['quietbay'])).toEqual([]);
  });

  it('can be run again, and after a step that failed', async () => {
    await close(w.asha);
    await eraseClosedAccount(w.asha);
    await eraseClosedAccount(w.asha);
  });
});

it('takes a person’s posts and comments out of groups, and gives a group they own to someone else', async () => {
  const asha = await createTestUser('asha');
  const ben = await createTestUser('ben');
  for (const [id, name] of [
    [asha, 'Asha'],
    [ben, 'Ben'],
  ] as const) {
    await getPool().query('UPDATE users SET display_name = $2 WHERE id = $1', [id, name]);
  }
  const { groupId } = await createGroup(asha, {
    name: 'Product people',
    description: 'Interview practice for product people.',
    topics: [],
    joinMode: 'open',
  });
  await joinOpenGroup(ben, groupId);
  const hers = await createPost(asha, groupId, { body: 'My own story' });
  const his = await createPost(ben, groupId, { body: 'His story' });
  await addComment(asha, his.postId as number, { body: 'My own comment' });
  await close(asha);
  await eraseClosedAccount(asha);
  expect(await rowsWith(['My own'])).toEqual([]);
  expect(
    await one('SELECT body, removed_by FROM group_posts WHERE id = $1', [hers.postId]),
  ).toEqual({ body: '', removed_by: 'author' });
  expect(
    await one(`SELECT user_id FROM group_members WHERE group_id = $1 AND role = 'owner'`, [
      groupId,
    ]),
  ).toEqual({ user_id: ben });
});

describe('insider sessions', () => {
  it('still pays an insider who gave a session and left before it was settled', async () => {
    const w = await makeInsiderWorld();
    const id = await book(w, w.asha);
    await setMeetingLink(w.ira, id, 'https://meet.example.test/abc', { now: NOW });
    const after = hours(3, SLOT);
    await close(w.ira, after);
    await eraseClosedAccount(w.ira, { now: after });
    expect(await sessionRow(id)).toMatchObject({
      status: 'confirmed',
      meeting_link: 'https://meet.example.test/abc',
    });
    // Her address waits for what she may be owed, however long that takes.
    await runAccountUpkeep({ now: hours(181 * DAY, after) });
    const kept = 'SELECT email FROM closed_accounts WHERE user_id = $1';
    expect(await one(kept, [w.ira])).toEqual({ email: 'ira@example.test' });
    await runInsiderUpkeep({ now: hours(182 * DAY, after) });
    expect(await sessionRow(id)).toMatchObject({ status: 'completed', meeting_link: null });
    await runAccountUpkeep({ now: hours(183 * DAY, after) });
    expect(await one(kept, [w.ira])).toEqual({ email: 'ira@example.test' });
  });

  it('goes by the hour the person left, not the hour the worker got to it', async () => {
    const w = await makeInsiderWorld();
    const id = await book(w, w.asha);
    await close(w.asha, hours(-25, SLOT));
    await eraseClosedAccount(w.asha, { now: hours(1, SLOT) });
    expect(await sessionRow(id)).toMatchObject({ status: 'cancelled' });
    // A day's notice is a full refund: nothing of it goes to the insider.
    expect(notices.some((n) => n.to.startsWith('ira') && /was cancelled/.test(n.subject))).toBe(
      true,
    );
    expect(notices.some((n) => /half of your payout/.test(n.body))).toBe(false);
  });

  it('gives back a payment that arrives after the candidate left', async () => {
    const w = await makeInsiderWorld();
    const { sessionId } = await holdSlot(
      w.asha,
      { insiderId: w.insiderId, minutes: 20, startsAt: SLOT.toISOString(), note: 'My note' },
      { now: NOW },
    );
    await getPool().query('UPDATE insider_sessions SET payment_started_at = $2 WHERE id = $1', [
      sessionId,
      NOW,
    ]);
    await close(w.asha, NOW);
    await eraseClosedAccount(w.asha, { now: NOW });
    notices.length = 0;
    const charge = { chargeId: 'late_1', status: 'succeeded' as const };
    expect(await recordCharge(sessionId, charge, hours(0.1))).toBe('returned');
    expect(await sessionRow(sessionId)).toMatchObject({ status: 'expired' });
    expect(notices).toEqual([]);
  });

  it('a suspended insider cannot free the mailbox by stopping before deleting', async () => {
    const w = await makeInsiderWorld();
    const hash = async () =>
      (await one('SELECT work_email_hash AS h FROM insider_profiles WHERE id = $1', [w.insiderId]))
        .h;
    const before = await hash();
    await suspendInsider(w.insiderId, { by: 'desk@rolish.example', reason: 'Sold a referral' });
    await stopBeingInsider(w.ira);
    await close(w.ira);
    await eraseClosedAccount(w.ira);
    expect(before).toBeTruthy();
    expect(await hash()).toBe(before);
  });

  it('refunds everyone who booked a person who leaves, and keeps the money on record', async () => {
    const w = await makeInsiderWorld();
    const id = await book(w, w.asha);
    await close(w.ira, NOW);
    await eraseClosedAccount(w.ira, { now: NOW });
    expect(await sessionRow(id)).toMatchObject({ status: 'cancelled', cancelled_by: 'insider' });
    expect(notices.some((n) => n.to.startsWith('asha') && /full refund/.test(n.body))).toBe(true);
    expect(notices.some((n) => n.to.includes('account.invalid'))).toBe(false);
    expect((await getSession(w.asha, id))?.settledPaise).toBe(60_000);
    const left = await rowsWith(['Ira']);
    expect(left.filter((row) => !row.startsWith('closed_accounts:'))).toEqual([]);
  });

  it('gives a leaving candidate the refund of that hour, and tells the insider', async () => {
    const w = await makeInsiderWorld();
    const id = await book(w, w.asha);
    const late = hours(-2, SLOT);
    await close(w.asha, late);
    await eraseClosedAccount(w.asha, { now: late });
    expect(await sessionRow(id)).toMatchObject({
      status: 'cancelled',
      cancelled_by: 'candidate',
      note: '',
    });
    expect(notices.some((n) => n.to.startsWith('ira') && /half of your payout/.test(n.body))).toBe(
      true,
    );
    // Rolish now owes Ira money. If she leaves as well, her address is kept until it is paid.
    await close(w.ira, late);
    await eraseClosedAccount(w.ira, { now: late });
    await runAccountUpkeep({ now: hours(181 * DAY, late) });
    const kept = 'SELECT email FROM closed_accounts WHERE user_id = $1';
    expect(await one(kept, [w.asha])).toEqual({ email: null });
    expect(await one(kept, [w.ira])).toEqual({ email: 'ira@example.test' });
  });
});

it('a hiring person stops acting for the company, whose own records stay', async () => {
  const w = await setUpApplicationWorld();
  await getPool().query(
    `INSERT INTO application_messages (application_id, sender_user_id, sender_side, body)
     VALUES ($1, $2, 'hiring', 'Thank you for writing')`,
    [w.applicationId, w.priya.user.id],
  );
  const email = await close(w.priya.user.id);
  await eraseClosedAccount(w.priya.user.id);
  expect(await loadUser(w.priya.user.id)).toMatchObject({
    companyId: null,
    isWorkEmailVerified: false,
  });
  expect(await rowsWith(['Thank you for writing'])).toHaveLength(1);
  const left = await rowsWith([email, 'priya.hiring@']);
  expect(left.filter((row) => !row.startsWith('closed_accounts:'))).toEqual([]);
});

describe('the upkeep', () => {
  it('finishes what was missed, looks once more, and blanks the kept record after 180 days', async () => {
    const id = await createTestUser('asha');
    const at = new Date('2026-12-27T06:00:00Z');
    await close(id, at);
    const state = () =>
      one('SELECT email, erased_at FROM closed_accounts WHERE user_id = $1', [id]);
    await runAccountUpkeep({ now: hours(0.2, at) });
    expect(await state()).toMatchObject({ erased_at: hours(0.2, at) });
    await runAccountUpkeep({ now: hours(2, at) });
    expect(await state()).toMatchObject({ erased_at: hours(2, at) });
    await runAccountUpkeep({ now: hours(179 * DAY, at) });
    expect(await state()).toEqual({ email: 'asha@example.test', erased_at: hours(2, at) });
    await runAccountUpkeep({ now: hours(180 * DAY, at) });
    expect(await state()).toMatchObject({ email: null });
  });
});

it('keeps the words of an open report until it is decided, and waits for no receipt', async () => {
  const w = await makeWorld();
  const { postId } = await createPost(w.ben, w.groupId, { body: 'Their words' });
  const { reportId } = await reportContent(w.asha, {
    kind: 'post',
    id: postId,
    category: 'spam',
    details: 'My report words',
  });
  await close(w.asha);
  await eraseClosedAccount(w.asha);
  const row = () =>
    one('SELECT details, acknowledged_by FROM group_reports WHERE id = $1', [reportId]);
  expect(await row()).toEqual({ details: 'My report words', acknowledged_by: 'Account deleted' });
  await getPool().query(
    `UPDATE group_reports SET resolved_at = now(), resolution = 'no_action' WHERE id = $1`,
    [reportId],
  );
  await purgeRemovedContent();
  expect((await row()).details).toBeNull();
});

it('every column that names a person is either erased or kept on purpose', async () => {
  const { rows } = await getPool().query<{ name: string }>(
    `SELECT c.conrelid::regclass::text || '.' || a.attname AS name
     FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass`,
  );
  // Add a new column here only when it must outlive the person, and say why.
  const kept = [
    'closed_accounts.user_id', // the record of the closing itself
    'audit_logs.actor_user_id', // what was done, by number only
    'companies.created_by_user_id',
    'posted_roles.posted_by_user_id', // the company's
    'application_notes.author_user_id',
    'application_messages.sender_user_id',
    'people_invitations.invited_by_user_id', // the company's side of a talk
    'people_invitation_messages.sender_user_id',
    'application_scorecards.author_user_id', // like a note: the company's, without the name
    'interviews.organiser_user_id',
    'offers.made_by_user_id',
    'removed_company_people.user_id', // keeps a removed person out
    'groups.created_by_user_id',
    'group_members.user_id',
    'group_members.removed_by_user_id',
    'group_invites.created_by_user_id',
    'group_posts.author_user_id', // blanked; reported text kept 180 days
    'group_posts.removed_by_user_id',
    'group_comments.author_user_id',
    'group_comments.removed_by_user_id',
    'group_reports.member_user_id',
    'group_reports.reporter_user_id',
    'group_reports.resolved_by_user_id',
    'group_takedowns.member_user_id',
    'insider_profiles.user_id', // blanked
    'insider_sessions.candidate_user_id', // money moved
    'insider_sessions.insider_user_id',
    'insider_payouts.user_id', // money moved; where it went is blanked
    'insider_reports.about_user_id',
    'insider_reports.reporter_user_id',
    'plan_passes.user_id',
    'ledger_entries.user_id',
    'dev_payments.user_id',
    // Emptied, not deleted, so that the weekly counts hold: see growth.test.ts.
    'pitch_arrivals.user_id',
    'role_shares.user_id',
    'role_share_arrivals.candidate_user_id',
    'friend_joins.inviter_user_id',
    'friend_joins.friend_user_id',
    'vouches.author_user_id',
  ];
  const { readFileSync, readdirSync, existsSync } = await import('node:fs');
  const erasing = readdirSync('src/modules')
    .flatMap((name) => [`src/modules/${name}/account.ts`, `src/modules/${name}/jobs.ts`])
    .concat('src/modules/profile/private-pay.ts', 'src/modules/network/queries.ts')
    .filter((file) => existsSync(file))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  const isErased = (column: string) => {
    const [table, field] = column.split('.') as [string, string];
    return (
      table === 'candidate_private_pay' ||
      table === 'notetaker_sessions' ||
      new RegExp(`DELETE FROM ${table} WHERE (\\w+ = \\$1 OR )?${field} = \\$1`).test(erasing)
    );
  };
  const names = rows.map((row) => row.name);
  expect(names.filter((name) => !kept.includes(name) && !isErased(name))).toEqual([]);
  expect(kept.filter((name) => !names.includes(name))).toEqual([]);
});
