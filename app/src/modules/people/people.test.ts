import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/worker/handlers';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';
import { eraseClosedAccount } from '@/modules/account-deletion/erase';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { holdCompany } from '@/modules/companies';
import { markCompanyReviewed, postRole, setRoleOpen, type RoleInput } from '@/modules/hiring';
import { openPlans } from '@/modules/plans/testing';
import { savePreferences, saveProfile } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import type { Notice } from '@/ports/notify';
import { resetDatabase } from '@/test/db';
import {
  addVerifiedHiringUser,
  captureNotices,
  codeIn,
  expectNoCandidatePay,
  loadUser,
  type VerifiedHiring,
} from '@/test/hiring';
import { PITCH_PREFERENCES, PITCH_PROFILE } from '@/test/pitch';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  answerInvitation,
  blockCompany,
  findPeople,
  getFinding,
  getOwnInvitation,
  getSentInvitation,
  invitePerson,
  INVITES_PER_DAY,
  listInvitationReports,
  listOwnInvitations,
  countInvitedUnread,
  findInvited,
  listSentInvitations,
  markInvitationSeen,
  openPerson,
  reportInvitation,
  sendInvitedMessage,
  sendTeamMessage,
  setFinding,
  setNoticeShown,
  settleInvitationReport,
  unblockCompany,
  withdrawInvitation,
} from './index';

const ROLE: RoleInput = {
  title: 'Senior Product Manager, Ledger',
  workMode: 'hybrid',
  location: 'Bengaluru',
  description: 'Own the ledger that small merchants reconcile against each day.',
  skills: ['Payments', 'SQL', 'Reconciliation'],
  experienceMinYears: 4,
  experienceMaxYears: 9,
  payMinInr: null,
  payMaxInr: null,
  applyMethod: 'kaam',
  applyLink: null,
};
const NOTE = 'We are rebuilding our ledger, and you have done payments and pricing before.';
const SECRET = /asha|sample|lantern|paperboat|example\.test|drop-off/i;

let meera: VerifiedHiring;
let zed: VerifiedHiring;
let roleId: number;
let zedRoleId: number;
let asha: number;
let notices: Notice[];

async function addPerson(label: string, change: Partial<typeof PITCH_PROFILE> = {}) {
  const userId = await createTestUser(label);
  await saveProfile(userId, { ...PITCH_PROFILE, ...change }, {});
  await savePreferences(userId, { ...PITCH_PREFERENCES, noticePeriodDays: 30 });
  await setFinding(userId, true);
  return userId;
}
const working = (company: string) => ({
  experience: [{ ...PITCH_PROFILE.experience[0]!, company }],
});
const see = async (who: VerifiedHiring, role: number, query = {}) =>
  (await findPeople(who.actor, role, query)).people;
const invite = async (who: VerifiedHiring, role: number) => {
  const [person] = await see(who, role);
  return (await invitePerson(who.actor, { roleId: role, key: person?.key, note: NOTE }))
    .invitationId;
};
const query = async (text: string, params: unknown[] = []) =>
  (await getPool().query(text, params)).rows as Record<string, unknown>[];

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  meera = await addVerifiedHiringUser('meera', 'meera@harbourline.example', {
    companyName: 'Harbourline (fictional)',
  });
  zed = await addVerifiedHiringUser('zed', 'zed@tidewater.example', {
    companyName: 'Tidewater Pay (fictional)',
  });
  await markCompanyReviewed(meera.companyId, true);
  await markCompanyReviewed(zed.companyId, true);
  ({ roleId } = await postRole(meera.actor, ROLE));
  ({ roleId: zedRoleId } = await postRole(zed.actor, ROLE));
  asha = await addPerson('asha');
  notices = captureNotices();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

describe('who is found', () => {
  it('is off until the candidate turns it on, and off again at once', async () => {
    const ben = await createTestUser('ben');
    await saveProfile(ben, PITCH_PROFILE, {});
    expect((await getFinding(ben)).isOn).toBe(false);
    expect(await see(meera, roleId)).toHaveLength(1);
    await setFinding(ben, true);
    expect(await see(meera, roleId)).toHaveLength(2);
    await setFinding(ben, false);
    await setFinding(asha, false);
    expect(await see(meera, roleId)).toEqual([]);
  });

  it('needs a confirmed profile, and a candidate', async () => {
    await expect(setFinding(await createTestUser('new'), true)).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(getFinding(meera.user.id)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('gives a new address each time, so an old one leads nowhere', async () => {
    const [before] = await see(meera, roleId);
    await setFinding(asha, false);
    expect(await openPerson(meera.actor, roleId, before?.key)).toBeNull();
    await setFinding(asha, true);
    expect(await openPerson(meera.actor, roleId, before?.key)).toBeNull();
    const [after] = await see(meera, roleId);
    expect(await openPerson(meera.actor, roleId, after?.key)).not.toBeNull();
  });

  it('shows exactly what the candidate’s own preview shows, and nothing that names them', async () => {
    const [found] = await see(meera, roleId);
    const opened = await openPerson(meera.actor, roleId, found?.key);
    expect(found?.card).toEqual((await getFinding(asha)).card);
    expect(opened).toEqual(found);
    const said = JSON.stringify(found);
    expect(said).not.toMatch(SECRET);
    expect(said).not.toContain(`"${asha}"`);
    expect(Object.keys(found!).sort()).toEqual(['card', 'fit', 'key']);
    expectNoCandidatePay(found);
  });

  it('shares the notice period only when they say so, and filters only on what is shared', async () => {
    expect((await see(meera, roleId))[0]?.card.noticeDays).toBeNull();
    expect(await see(meera, roleId, { notice: '60' })).toEqual([]);
    await setNoticeShown(asha, true);
    expect((await see(meera, roleId, { notice: '60' }))[0]?.card.noticeDays).toBe(30);
    expect(await see(meera, roleId, { notice: '15' })).toEqual([]);
  });

  it('filters by years, city, remote, kind of work and the role’s own skills', async () => {
    const found = async (query: object) => (await see(meera, roleId, query)).length;
    expect(await found({ years: '6' })).toBe(1);
    expect(await found({ years: '20' })).toBe(0);
    expect(await found({ city: 'Bengaluru' })).toBe(1);
    expect(await found({ city: 'Pune' })).toBe(0);
    expect(await found({ remote: '1' })).toBe(0);
    expect(await found({ skill: ['SQL', 'Payments'] })).toBe(1);
    expect(await found({ skill: 'Reconciliation' })).toBe(0);
    // Somebody abroad is found by where they live, and by nothing they typed.
    await addPerson('omar', { location: '12 Elm Street, Dubai' });
    const dubai = 'Dubai, United Arab Emirates';
    expect(await found({ city: dubai })).toBe(1);
    expect((await findPeople(meera.actor, roleId, {})).cities).toEqual(['Bengaluru', dubai]);
    expect(await found({ city: '12 Elm Street, Dubai', skill: 'SQL' })).toBe(2);
    // Not a skill of the role: it is not looked for, and nothing typed is kept.
    expect(await found({ skill: 'Asha Sample', city: 'Asha' })).toBe(2);
  });
});

describe('who is never shown', () => {
  it('hides a candidate from where they work now, under any spelling', async () => {
    for (const [index, name] of [
      'Harbourline',
      'HARBOUR LINE PVT LTD',
      'Harbourline Technologies India',
      'harbourline.example',
    ].entries()) {
      const label = `worker${index}`;
      const userId = await addPerson(label, working(name));
      expect(await see(meera, roleId), name).toHaveLength(1);
      expect(await see(zed, zedRoleId), name).toHaveLength(2);
      await setFinding(userId, false);
    }
  });

  it('hides them by the address they sign in with', async () => {
    await getPool().query(`UPDATE users SET email = 'asha@eu.harbourline.example' WHERE id = $1`, [
      asha,
    ]);
    expect(await see(meera, roleId)).toEqual([]);
    expect(await see(zed, zedRoleId)).toHaveLength(1);
  });

  it('hides them by a colleague’s checked address where the company’s own record lacks it', async () => {
    await getPool().query(
      `UPDATE hiring_profiles SET work_email = 'meera@harbourline-people.example' WHERE user_id = $1`,
      [meera.user.id],
    );
    await getPool().query(
      `UPDATE users SET email = 'asha@harbourline-people.example' WHERE id = $1`,
      [asha],
    );
    expect(await see(meera, roleId)).toEqual([]);
  });

  it('hides them from a company they block, in the list, when opened and when invited', async () => {
    const [found] = await see(meera, roleId);
    await blockCompany(asha, 'Harbourline');
    expect(await see(meera, roleId)).toEqual([]);
    expect(await openPerson(meera.actor, roleId, found?.key)).toBeNull();
    await expect(
      invitePerson(meera.actor, { roleId, key: found?.key, note: NOTE }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(await see(zed, zedRoleId)).toHaveLength(1);
    const [block] = (await getFinding(asha)).blocked;
    await unblockCompany(zed.user.id, block!.id).catch(() => undefined);
    expect(await see(meera, roleId)).toEqual([]);
    await unblockCompany(asha, block!.id);
    expect(await see(meera, roleId)).toHaveLength(1);
  });

  it('leaves out closed accounts, and shows nobody to a company that is not reviewed or on hold', async () => {
    await markCompanyReviewed(zed.companyId, false);
    expect((await findPeople(zed.actor, zedRoleId, {})).everyone).toBe(0);
    const [found] = await see(meera, roleId);
    await holdCompany(meera.companyId, { reason: 'misuse', by: 'staff:100' });
    await expect(findPeople(meera.actor, roleId, {})).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      invitePerson(meera.actor, { roleId, key: found?.key, note: NOTE }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('searches only for an open role of the caller’s own company', async () => {
    await expect(findPeople(meera.actor, zedRoleId, {})).rejects.toMatchObject({
      code: 'not_found',
    });
    const [found] = await see(meera, roleId);
    await expect(
      invitePerson(meera.actor, { roleId: zedRoleId, key: found?.key, note: NOTE }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await setRoleOpen(meera.actor, roleId, false);
    await expect(findPeople(meera.actor, roleId, {})).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('an invitation', () => {
  it('keeps the name back until a yes, and then opens the talk', async () => {
    const id = await invite(meera, roleId);
    const before = [
      await listSentInvitations(meera.actor),
      await getSentInvitation(meera.actor, id),
    ];
    expect(JSON.stringify(before)).not.toMatch(SECRET);
    // What the search showed is kept with it, so that two of them can be told apart.
    expect(before[1]).toMatchObject({ card: { city: 'Bengaluru', years: expect.any(Number) } });
    expect(await findInvited(meera.actor, 'asha')).toEqual([]);
    await expect(sendTeamMessage(meera.actor, id, 'Hello?')).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(sendInvitedMessage(asha, id, 'Hello?')).rejects.toMatchObject({
      code: 'conflict',
    });
    expect(await getOwnInvitation(asha, id)).toMatchObject({
      companyName: 'Harbourline (fictional)',
      roleTitle: ROLE.title,
      note: NOTE,
      needsAnswer: true,
      invitedBy: { name: 'Meera Example', jobTitle: 'Head of Product' },
    });
    // Asked once: they are not in the search while they think, nor after.
    expect(await see(meera, roleId)).toEqual([]);

    await answerInvitation(asha, id, 'yes');
    expect(await getSentInvitation(meera.actor, id)).toMatchObject({
      status: 'accepted',
      candidateName: 'Asha Sample',
    });
    await sendTeamMessage(meera.actor, id, 'Thank you. Could we talk on Friday?');
    expect(await listOwnInvitations(asha)).toMatchObject([{ unread: 1, needsAnswer: true }]);
    await markInvitationSeen({ candidateUserId: asha }, id);
    await sendInvitedMessage(asha, id, 'Friday works.');
    expect(await listOwnInvitations(asha)).toMatchObject([{ unread: 0, needsAnswer: false }]);
    const talk = await getSentInvitation(meera.actor, id);
    expect(talk?.unread).toBe(1);
    expect(await countInvitedUnread(meera.actor)).toBe(1);
    expect(await countInvitedUnread(zed.actor)).toBe(0);
    // From the yes on they are found by name, by their own team only.
    expect(await findInvited(meera.actor, 'sam')).toEqual([
      { invitationId: id, name: 'Asha Sample', roleTitle: ROLE.title },
    ]);
    expect(await findInvited(zed.actor, 'sam')).toEqual([]);
    expect(talk?.messages.map(({ side, body }) => [side, body])).toEqual([
      ['hiring', 'Thank you. Could we talk on Friday?'],
      ['candidate', 'Friday works.'],
    ]);
    // Emails say where to look, never who or what.
    expect(notices).toHaveLength(4);
    expect(JSON.stringify(notices.map(({ subject, body }) => subject + body))).not.toMatch(
      /asha|harbourline|ledger|friday/i,
    );
  });

  it('a no tells the team only that it is a no, and nobody is written to', async () => {
    const id = await invite(meera, roleId);
    notices.length = 0;
    await answerInvitation(asha, id, 'no');
    const sent = await getSentInvitation(meera.actor, id);
    expect(sent).toMatchObject({ status: 'declined', candidateName: null, card: null });
    expect(JSON.stringify(sent)).not.toMatch(SECRET);
    expect(notices).toEqual([]);
    expect(await see(meera, roleId)).toEqual([]);
    await expect(answerInvitation(asha, id, 'yes')).rejects.toMatchObject({ code: 'conflict' });
  });

  it('is read and changed by its own two sides and nobody else', async () => {
    const id = await invite(meera, roleId);
    const ben = await addPerson('ben');
    expect(await getSentInvitation(zed.actor, id)).toBeNull();
    expect(await listSentInvitations(zed.actor)).toEqual([]);
    expect(await getOwnInvitation(ben, id)).toBeNull();
    const refused = { code: 'not_found' };
    await expect(answerInvitation(ben, id, 'yes')).rejects.toMatchObject(refused);
    await expect(reportInvitation(ben, id, 'rude')).rejects.toMatchObject(refused);
    await expect(withdrawInvitation(zed.actor, id)).rejects.toMatchObject(refused);
    await answerInvitation(asha, id, 'yes');
    await expect(sendTeamMessage(zed.actor, id, 'Hi')).rejects.toMatchObject(refused);
    await expect(sendInvitedMessage(ben, id, 'Hi')).rejects.toMatchObject(refused);
    await sendTeamMessage(meera.actor, id, 'Hi');
    await markInvitationSeen({ candidateUserId: ben }, id);
    expect((await listOwnInvitations(asha))[0]?.unread).toBe(1);
  });

  it('needs a note that says something, and a person who is there', async () => {
    const [found] = await see(meera, roleId);
    await expect(
      invitePerson(meera.actor, { roleId, key: found?.key, note: 'Hi' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      invitePerson(meera.actor, { roleId, key: asha, note: NOTE }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await setFinding(asha, false);
    await expect(
      invitePerson(meera.actor, { roleId, key: found?.key, note: NOTE }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('stops at the day’s limit for the whole team', async () => {
    const ravi = await addVerifiedHiringUser('ravi', 'ravi@harbourline.example');
    for (let index = 0; index < INVITES_PER_DAY; index += 1) {
      await addPerson(`more${index}`);
      await invite(index % 2 ? meera : ravi, roleId);
    }
    await expect(invite(ravi, roleId)).rejects.toMatchObject({ code: 'rate_limited' });
    const tomorrow = new Date(Date.now() + 25 * 3_600_000);
    const [found] = await see(meera, roleId);
    await invitePerson(meera.actor, { roleId, key: found?.key, note: NOTE }, { now: tomorrow });
  });

  it('counts against the month once passes are open, and a refused one leaves nothing', async () => {
    openPlans('2020-01-01');
    const { rows } = await getPool().query<{ company_id: number }>(
      `INSERT INTO plan_uses (company_id, feature, reference, used_at)
       SELECT $1, 'people_invite', 'earlier:' || n, now() FROM generate_series(1, 9) n
       RETURNING company_id`,
      [meera.actor.companyId],
    );
    expect(rows).toHaveLength(9);
    await addPerson('one more');
    await invite(meera, roleId);
    await expect(invite(meera, roleId)).rejects.toThrow(/10 free invitations are used/);
    expect(await listSentInvitations(meera.actor)).toHaveLength(1);
  });

  it('taken back, it is gone for the candidate', async () => {
    const id = await invite(meera, roleId);
    await withdrawInvitation(meera.actor, id);
    expect(await listOwnInvitations(asha)).toEqual([]);
    await expect(answerInvitation(asha, id, 'yes')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('blocking the company answers no and closes the talk', async () => {
    const id = await invite(meera, roleId);
    await blockCompany(asha, 'harbourline.example');
    // The name typed was its site: the invitation itself still waits, but can never be a yes.
    await expect(answerInvitation(asha, id, 'yes')).rejects.toMatchObject({ code: 'conflict' });
    await blockCompany(asha, 'Harbourline');
    expect((await getSentInvitation(meera.actor, id))?.status).toBe('declined');
  });

  it('after a yes, blocking the company ends what it can write', async () => {
    const id = await invite(meera, roleId);
    await answerInvitation(asha, id, 'yes');
    await blockCompany(asha, 'Harbourline');
    await expect(sendTeamMessage(meera.actor, id, 'Hello')).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('a report reaches staff without the reporter, and the company never sees them again', async () => {
    const id = await invite(meera, roleId);
    await reportInvitation(asha, id, 'asks_money');
    const reports = await listInvitationReports();
    expect(reports).toMatchObject([{ invitationId: id, reason: 'asks_money', note: NOTE }]);
    expect(JSON.stringify(reports)).not.toMatch(/candidate|asha/i);
    // The team is told no more than of any other no.
    expect(await getSentInvitation(meera.actor, id)).toMatchObject({ status: 'declined' });
    expect(JSON.stringify(await getSentInvitation(meera.actor, id))).not.toMatch(/report/i);
    const { roleId: other } = await postRole(meera.actor, ROLE);
    expect(await see(meera, other)).toEqual([]);
    await settleInvitationReport(id);
    expect(await listInvitationReports()).toEqual([]);
  });
});

describe('what is kept', () => {
  it('logs who looked by number only, and tells the candidate how many', async () => {
    const [found] = await see(meera, roleId);
    await openPerson(meera.actor, roleId, found?.key);
    await openPerson(meera.actor, roleId, found?.key);
    const [other] = await see(zed, zedRoleId);
    await openPerson(zed.actor, zedRoleId, other?.key);
    expect((await getFinding(asha)).views).toEqual({ teams: 2, times: 2 });
    const rows = await query('SELECT * FROM people_views ORDER BY id');
    expect(rows.map((row) => row.kind)).toEqual(['search', 'open', 'search', 'open']);
    expect(JSON.stringify(rows)).not.toMatch(SECRET);
  });

  it('puts no personal detail in the audit log', async () => {
    const id = await invite(meera, roleId);
    await blockCompany(asha, 'Tidewater');
    await answerInvitation(asha, id, 'yes');
    const rows = await query(`SELECT detail FROM audit_logs
      WHERE action LIKE 'invitation.%' OR action LIKE 'finding.%'`);
    expect(rows.length).toBeGreaterThan(3);
    expect(JSON.stringify(rows)).not.toMatch(/asha|tidewater|ledger|payments/i);
  });

  it('erases all of it with the account, from the company’s screens too', async () => {
    const id = await invite(meera, roleId);
    await blockCompany(asha, 'Tidewater');
    await answerInvitation(asha, id, 'yes');
    await sendTeamMessage(meera.actor, id, 'Hello');
    await sendInvitedMessage(asha, id, 'Hello back');
    const user = await loadUser(asha);
    const seen = captureNotices();
    await requestDeletionCode(user);
    await deleteAccount(user, codeIn(seen.at(-1)));
    // Closed and not yet erased: already nobody can find them.
    expect(await see(zed, zedRoleId)).toEqual([]);
    await eraseClosedAccount(asha);
    for (const [table, column] of [
      ['candidate_finding', 'user_id'],
      ['candidate_blocked_companies', 'user_id'],
      ['people_views', 'candidate_user_id'],
      ['people_invitations', 'candidate_user_id'],
    ]) {
      expect(await query(`SELECT 1 FROM ${table} WHERE ${column} = $1`, [asha]), table).toEqual([]);
    }
    expect(await query('SELECT 1 FROM people_invitation_messages')).toEqual([]);
    expect(await getSentInvitation(meera.actor, id)).toBeNull();
  });
});
