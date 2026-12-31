import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/worker/handlers';
import { eraseClosedAccount } from '@/modules/account-deletion/erase';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';
import { closeDb, getDb, getPool } from '@/lib/db';
import { resetConfig } from '@/lib/config';
import {
  getApplication,
  listApplicants,
  markCompanyReviewed,
  moveStage,
  postRole,
  setRoleOpen,
} from '@/modules/hiring';
import { setPageEnabled } from '@/modules/outreach';
import { getFinding } from '@/modules/people';
import { getAllowance, takeOne } from '@/modules/plans';
import { NOW, days, openPlans } from '@/modules/plans/testing';
import { resetPorts } from '@/ports/registry';
import {
  APPLIED,
  putOnHold,
  setUpApplicationWorld,
  type ApplicationWorld,
} from '@/test/applications';
import { resetDatabase } from '@/test/db';
import { addHiringUser, captureNotices, codeIn, loadUser } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import { settleCameBy } from './came-by';
import {
  countInviteVisit,
  getInviteOverview,
  getOwnInviteCode,
  giftTerms,
  markNudge,
  mayNudge,
  readInvite,
  recordFriendJoined,
  settleFirstPitches,
} from './invites';
import {
  closePitchCameWith,
  companyOfPitchPage,
  getPitchCameWith,
  isPitchPage,
  joinFromPitch,
  mayOfferDoor,
  recordPitchArrival,
} from './pitch-door';
import {
  closedShareTitle,
  countShareVisit,
  getRoleShare,
  markRoleShared,
  openRoleShare,
  recordShareArrival,
} from './role-share';
import { shareWords } from './share-rules';
import { listGrowthWeeks } from './stats';
import {
  decideVouch,
  getTeamVouch,
  listOwnVouches,
  listShownVouches,
  listVouchesOnApplication,
  takeBackVouch,
  writeVouch,
} from './vouches';

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15';
const q = async <T extends object>(sql: string, values: unknown[] = []) =>
  (await getPool().query<T>(sql, values)).rows;

beforeEach(() => resetDatabase());
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

describe('a pitch brings the company', () => {
  let world: ApplicationWorld;
  let token: string;
  beforeEach(async () => {
    world = await setUpApplicationWorld();
    [{ token } = { token: '' }] = await q<{ token: string }>(
      'SELECT page_token AS token FROM pitch_outreach WHERE pitch_id = $1',
      [world.pitchId],
    );
  });

  it('offers the way in to strangers and the team, not to candidates or another company', async () => {
    expect(await mayOfferDoor(token, null)).toBe(true);
    expect(await mayOfferDoor(token, await loadUser(world.asha))).toBe(false);
    expect(await mayOfferDoor(token, world.zed.user)).toBe(false);
    expect(await mayOfferDoor(token, world.priya.user)).toBe(true);
    expect(await mayOfferDoor(token, await addHiringUser('new'))).toBe(true);
  });

  it('leads somebody whose work email is checked there to that pitch', async () => {
    const user = await addHiringUser('meera');
    expect(await settleCameBy(user, { pitch: token }, true, { now: APPLIED })).toBe(
      '/hiring/verify',
    );
    expect(await joinFromPitch(user.id)).toBeNull();
    // The existing check, through its own functions.
    await q(
      `INSERT INTO hiring_profiles (user_id, job_title, work_email, work_email_verified_at)
       VALUES ($1, 'Head', 'meera@tidewater.example', now())`,
      [user.id],
    );
    await q('UPDATE users SET company_id = $2, is_work_email_verified = true WHERE id = $1', [
      user.id,
      world.priya.companyId,
    ]);
    expect(await joinFromPitch(user.id)).toBe('/hiring/applicants');
    const mine = await getPitchCameWith({ userId: user.id, companyId: world.priya.companyId });
    expect(mine).toMatchObject({ token, applicationId: world.applicationId });
    const [row] = await q<{ joined_at: Date; is_first_there: boolean }>(
      'SELECT joined_at, is_first_there FROM pitch_arrivals',
    );
    expect(row?.joined_at).not.toBeNull();
    expect(row?.is_first_there).toBe(false);
    // A colleague did not come by it, so it does not stand on top for them.
    expect(await getPitchCameWith(world.ravi.actor)).toBeNull();
    await closePitchCameWith(world.ravi.user.id, mine!.arrivalId);
    expect(
      await getPitchCameWith({ userId: user.id, companyId: world.priya.companyId }),
    ).not.toBeNull();
    await closePitchCameWith(user.id, mine!.arrivalId);
    expect(
      await getPitchCameWith({ userId: user.id, companyId: world.priya.companyId }),
    ).toBeNull();
  });

  it('opens nothing for another company, or once the page is taken down', async () => {
    expect(await recordPitchArrival(world.zed.user.id, token)).toBe(true);
    expect(await joinFromPitch(world.zed.user.id)).toBeNull();
    expect(await getPitchCameWith(world.zed.actor)).toBeNull();
    expect((await listApplicants(world.zed.actor, {})).items).toEqual([]);

    await recordPitchArrival(world.priya.user.id, token);
    expect(await getPitchCameWith(world.priya.actor)).not.toBeNull();
    await setPageEnabled(world.asha, world.pitchId, false);
    expect(await getPitchCameWith(world.priya.actor)).toBeNull();
    expect(await isPitchPage(token)).toBe(false);
    expect(await companyOfPitchPage(token)).toBeNull();
  });

  it('takes no made-up address, and never a candidate', async () => {
    for (const bad of [undefined, '', '../hiring', 'https://evil.example', 'x'.repeat(43)]) {
      expect(await recordPitchArrival(world.priya.user.id, bad)).toBe(false);
      expect(await companyOfPitchPage(bad)).toBeNull();
    }
    expect(await recordPitchArrival(world.asha, token)).toBe(false);
    expect(
      await settleCameBy(world.priya.user, { pitch: 'https://evil.example' }, false),
    ).toBeNull();
  });

  it('counts the first person of a company through the real check', async () => {
    await q('DELETE FROM hiring_profiles');
    await q('UPDATE users SET company_id = NULL, is_work_email_verified = false');
    const lead = await addHiringUser('lead');
    await recordPitchArrival(lead.id, token, { now: new Date(Date.now() - 60_000) });
    await q(`UPDATE users SET email = 'lead@tidewater.example' WHERE id = $1`, [lead.id]);
    const { confirmWorkEmailCode, requestWorkEmailCode } = await import('@/modules/hiring');
    const notices = captureNotices();
    await requestWorkEmailCode(
      await loadUser(lead.id),
      {
        fullName: 'Lead Example',
        jobTitle: 'Head of Product',
        email: 'lead@tidewater.example',
      },
      { ip: null },
    );
    await confirmWorkEmailCode(await loadUser(lead.id), codeIn(notices.at(-1)));
    expect(await joinFromPitch(lead.id)).toBe('/hiring/applicants');
    expect(await q('SELECT is_first_there FROM pitch_arrivals')).toEqual([
      { is_first_there: true },
    ]);
    expect((await listGrowthWeeks())[0]).toMatchObject({ companiesJoined: 1 });
  });
});

const ROLE = {
  title: 'Product Manager',
  workMode: 'remote',
  location: 'India',
  description: 'Own the ledger that small merchants reconcile against, end to end, every day.',
  skills: ['SQL'],
  experienceMinYears: 2,
  experienceMaxYears: 6,
  payMinInr: 2_000_000,
  payMaxInr: 3_000_000,
  applyMethod: 'kaam',
  applyLink: null,
};

describe('a role brings job seekers', () => {
  it('gives each team member a link, counts by link, and nobody else’s role', async () => {
    const world = await setUpApplicationWorld();
    await markCompanyReviewed(world.priya.companyId, true);
    const { roleId } = await postRole(world.priya.actor, ROLE);
    const mine = await getRoleShare(world.priya.actor, roleId);
    expect(mine).toMatchObject({
      isShared: false,
      counts: [{ isYou: true, opened: 0, applied: 0 }],
    });
    expect((await getRoleShare(world.priya.actor, roleId))?.code).toBe(mine?.code);
    expect(await getRoleShare(world.zed.actor, roleId)).toBeNull();
    const ravis = await getRoleShare(world.ravi.actor, roleId);
    expect(ravis?.code).not.toBe(mine?.code);

    const link = await openRoleShare(mine?.code);
    expect(link?.roleId).toBe(roleId);
    expect(await openRoleShare('nope')).toBeNull();
    expect(await openRoleShare('x'.repeat(24))).toBeNull();
    expect(await countShareVisit(link!.shareId, { userAgent: 'LinkedInBot/1.0' })).toBe(false);
    expect(await countShareVisit(link!.shareId, { userAgent: BROWSER })).toBe(true);

    const ben = await createTestUser('ben');
    await recordShareArrival(ben, mine?.code);
    // The first link keeps them.
    await recordShareArrival(ben, ravis?.code);
    await recordShareArrival(world.zed.user.id, mine?.code);
    await q(
      `INSERT INTO applications (role_id, company_id, candidate_user_id, pitch_id, source,
         candidate_name, email_subject, email_body, case_study_body, resume_body, content_hash)
       SELECT $1, $2, $3, $4, 'kaam_apply', 'Ben', 's', 'b', 'c', 'r', repeat('a', 64)`,
      [roleId, world.priya.companyId, ben, await pitchFor(ben, roleId, world.priya.companyId)],
    );
    await markRoleShared(world.priya.actor, roleId);
    const after = await getRoleShare(world.ravi.actor, roleId);
    expect(after?.counts).toEqual([
      { name: 'Priya Example', isYou: false, opened: 1, applied: 1 },
      { name: 'Ravi Example', isYou: true, opened: 0, applied: 0 },
    ]);
    expect(JSON.stringify(after)).not.toContain('Ben');

    expect(await closedShareTitle(mine?.code)).toBeNull();
    await setRoleOpen(world.priya.actor, roleId, false);
    expect(await openRoleShare(mine?.code)).toBeNull();
    // The page it ends on may lead to jobs like it. No hint for a wrong code or a held company.
    expect(await closedShareTitle(mine?.code)).toBe('Product Manager');
    expect(await closedShareTitle('x'.repeat(24))).toBeNull();
    await putOnHold(world.priya);
    expect(await closedShareTitle(mine?.code)).toBeNull();
  });

  it('suggests words that are true of the way the role takes applications', () => {
    const role = { title: 'Product Manager', place: 'Pune', isOnRolish: true };
    expect(shareWords(role, 'Tidewater', 'https://x.test/j/1')).toMatch(
      /^We are hiring: Product Manager at Tidewater \(Pune\)\.\n\nAnswer with an idea/,
    );
    expect(shareWords({ ...role, isOnRolish: false }, 'Tidewater', 'l')).not.toMatch(/idea/);
  });
});

/** A pitch row for an application, whatever columns pitches needs, copied from none. */
async function pitchFor(userId: number, roleId: number, companyId: number): Promise<number> {
  const [found] = await q<{ id: number }>(
    'SELECT id FROM pitches WHERE user_id = $1 AND role_id = $2',
    [userId, roleId],
  );
  if (found) return found.id;
  const [made] = await q<{ id: number }>(
    'INSERT INTO pitches (user_id, role_id, company_id) VALUES ($1, $2, $3) RETURNING id',
    [userId, roleId, companyId],
  );
  return made!.id;
}

describe('a friend brings a friend', () => {
  let asha: number;
  let code: string;
  beforeEach(async () => {
    asha = await person('asha');
    code = await getOwnInviteCode(asha);
  });
  /** Joined after plans opened, so that they have a monthly limit. */
  async function person(label: string, email = `${label}@example.test`): Promise<number> {
    const id = await createTestUser(label);
    await q('UPDATE users SET created_at = $2, email = $3, display_name = $4 WHERE id = $1', [
      id,
      NOW,
      email,
      `${label[0]!.toUpperCase()}${label.slice(1)} Sample`,
    ]);
    return id;
  }
  /** Marked as sent by Rolish at that time. The role is only something to point at. */
  async function sends(userId: number, at: Date): Promise<void> {
    const [company] = await q<{ id: number }>(
      `INSERT INTO companies (name, website_domain) VALUES ('T', $1) RETURNING id`,
      [`t${userId}.example`],
    );
    const [role] = await q<{ id: number }>(
      `INSERT INTO roles (company_id, provider, external_id, title, india_fit, first_seen_at, last_seen_at,
         content_hash, description_text, apply_url)
       VALUES ($1, 'greenhouse', $2, 'PM', 'india', $3, $3, repeat('a', 64), 'x', 'https://t.example')
       RETURNING id`,
      [company!.id, `r${userId}`, NOW],
    );
    const id = await pitchFor(userId, role!.id, company!.id);
    await q(
      `UPDATE pitches SET status = 'approved', approved_at = $2, approved_hash = repeat('a', 64),
         approved_candidate_name = 'Friend Sample', sent_at = $2 WHERE id = $1`,
      [id, at],
    );
  }
  const giftsOf = async (userId: number) =>
    (await getAllowance({ userId }, 'pitch', { now: days(1) })).gifts;

  it('gives both two pitches when the friend sends a first one, once, and nothing for joining', async () => {
    openPlans();
    const ben = await person('ben');
    expect(await recordFriendJoined(ben, code, { now: NOW })).toBe(true);
    await settleFirstPitches({ now: NOW });
    expect(await giftsOf(asha)).toEqual({ limit: 0, left: 0 });
    await sends(ben, days(1));
    expect(await settleFirstPitches({ now: days(1) })).toBe(1);
    expect(await settleFirstPitches({ now: days(2) })).toBe(0);
    expect(await giftsOf(asha)).toEqual({ limit: 2, left: 2 });
    expect(await giftsOf(ben)).toEqual({ limit: 2, left: 2 });
    const seen = await getInviteOverview(asha, { now: days(1) });
    expect(seen).toMatchObject({ rewarded: 1, giftsLeft: 2, friends: [{ name: 'Ben', given: 2 }] });
    expect(JSON.stringify(seen)).not.toMatch(/Sample|example\.test/);
    expect((await getInviteOverview(ben, { now: days(1) })).cameBy).toBe('Asha');
  });

  it('uses a gift only after what is free, and then says so', async () => {
    openPlans();
    const ben = await person('ben');
    await recordFriendJoined(ben, code, { now: NOW });
    await sends(ben, days(1));
    await settleFirstPitches({ now: days(1) });
    for (let n = 1; n <= 7; n += 1) {
      await takeOneIn(asha, `pitch:${n}`);
    }
    const uses = await q<{ gift: boolean }>(
      'SELECT gift_id IS NOT NULL AS gift FROM plan_uses WHERE user_id = $1 ORDER BY id',
      [asha],
    );
    expect(uses.map(({ gift }) => gift)).toEqual([false, false, false, false, false, true, true]);
    expect((await getAllowance({ userId: asha }, 'pitch', { now: days(1) })).usedThisMonth).toBe(7);
    await expect(takeOneIn(asha, 'pitch:8')).rejects.toThrow(/and the 2 you were given/);
  });

  it('stops at ten friends a year, and goes on in the next', async () => {
    openPlans();
    for (let n = 0; n < 11; n += 1) {
      const friend = await person(`f${n}`);
      await recordFriendJoined(friend, code, { now: NOW });
      await sends(friend, days(1));
    }
    expect(await settleFirstPitches({ now: days(1) })).toBe(11);
    expect(await giftsOf(asha)).toEqual({ limit: 20, left: 20 });
    // The eleventh friend still gets theirs.
    expect((await q(`SELECT 1 FROM plan_gifts WHERE reason = 'was_invited'`)).length).toBe(11);
    const late = await person('late');
    const nextYear = new Date('2028-01-01T00:00:00+05:30');
    await recordFriendJoined(late, code, { now: NOW });
    await sends(late, days(2));
    await settleFirstPitches({ now: nextYear });
    expect(await giftsOf(asha)).toEqual({ limit: 22, left: 22 });
  });

  it('notes nobody who is here already or is the inviter', async () => {
    openPlans();
    expect(await recordFriendJoined(asha, code)).toBe(false);
    await q(`UPDATE users SET email = 'asha.sample@gmail.com' WHERE id = $1`, [asha]);
    const again = await person('x', 'ashasample+two@googlemail.com');
    expect(await recordFriendJoined(again, code)).toBe(false);

    const old = await person('old', 'ben@example.test');
    const twin = await person('twin', 'ben+new@example.test');
    expect(await recordFriendJoined(twin, code)).toBe(false);
    // Somebody known already signs in again with an invite in hand.
    await settleCameBy(await loadUser(old), { friend: code }, false);
    expect(await q('SELECT 1 FROM friend_joins')).toEqual([]);
  });

  it('promises and gives no pitches while plans are not open', async () => {
    openPlans(null);
    expect(giftTerms(NOW)).toEqual({ pitches: null });
    const ben = await person('ben');
    await recordFriendJoined(ben, code, { now: NOW });
    await sends(ben, days(1));
    await settleFirstPitches({ now: days(1) });
    expect(await q('SELECT 1 FROM plan_gifts')).toEqual([]);
    expect(await getInviteOverview(asha, { now: days(1) })).toMatchObject({
      terms: { pitches: null },
      friends: [{ name: 'Ben', given: 0 }],
    });
  });

  it('reads only a real code, and counts a visit once a minute without robots', async () => {
    expect(await readInvite(code)).toEqual({ inviterId: asha, inviterName: 'Asha' });
    for (const bad of [undefined, '', code.slice(1), 'x'.repeat(24)]) {
      expect(await readInvite(bad)).toBeNull();
    }
    expect(await countInviteVisit(code, { userAgent: 'WhatsApp/2.23' })).toBe(false);
    expect(await countInviteVisit(code, { userAgent: BROWSER, now: NOW })).toBe(true);
    expect(await countInviteVisit(code, { userAgent: BROWSER, now: NOW })).toBe(false);
  });

  it('asks once, at a fresh pitch, and not again once put away', async () => {
    const fresh = { sentAt: NOW, repliedAt: null };
    expect(await mayNudge(asha, { sentAt: days(-9), repliedAt: null }, { now: NOW })).toBe(false);
    expect(await mayNudge(asha, fresh, { now: NOW })).toBe(true);
    await markNudge(asha, 'shown');
    await q('UPDATE friend_links SET nudge_shown_at = $1', [NOW]);
    expect(await mayNudge(asha, fresh, { now: NOW })).toBe(true);
    expect(await mayNudge(asha, fresh, { now: days(1) })).toBe(false);
    await markNudge(asha, 'closed');
    expect(await mayNudge(asha, fresh, { now: NOW })).toBe(false);
  });

  it('leaves only counts behind when either deletes their account', async () => {
    openPlans();
    const ben = await person('ben');
    await recordFriendJoined(ben, code, { now: NOW });
    await countInviteVisit(code, { userAgent: BROWSER, now: NOW });
    await sends(ben, days(1));
    await settleFirstPitches({ now: days(1) });
    for (const id of [ben, asha]) {
      const leaving = await loadUser(id);
      const notices = captureNotices();
      await requestDeletionCode(leaving);
      await deleteAccount(leaving, codeIn(notices.at(-1)));
      await eraseClosedAccount(id);
      if (id === ben) expect((await getInviteOverview(asha)).friends).toEqual([]);
    }
    expect(await q('SELECT inviter_user_id, friend_user_id FROM friend_joins')).toEqual([
      { inviter_user_id: null, friend_user_id: null },
    ]);
    expect(await q('SELECT 1 FROM friend_links')).toEqual([]);
    expect(await q('SELECT 1 FROM plan_gifts')).toEqual([]);
    expect(await q('SELECT link_id FROM friend_link_visits')).toEqual([{ link_id: null }]);
    expect(await readInvite(code)).toBeNull();
  });
});

const takeOneIn = (userId: number, reference: string) =>
  getDb().transaction((tx) => takeOne(tx, { userId }, 'pitch', reference, { now: days(2) }));

describe('the no that helps', () => {
  const LINE = 'The plan for the first month was one we could have started on the next day.';
  const VOUCH = { line: LINE, saw: ['good_plan', 'careful_facts'], mayNameCompany: false };
  let world: ApplicationWorld;
  beforeEach(async () => {
    world = await setUpApplicationWorld();
    await markCompanyReviewed(world.priya.companyId, true);
  });
  const pass = () => moveStage(world.priya.actor, world.applicationId, 'not_moving_forward');

  it('waits for the no, is written once, and only by that team', async () => {
    const { priya, ravi, zed, applicationId } = world;
    await expect(writeVouch(priya.actor, applicationId, VOUCH)).rejects.toMatchObject({
      code: 'conflict',
    });
    await pass();
    expect((await getTeamVouch(ravi.actor, applicationId)).canVouch).toBe(true);
    expect(await getTeamVouch(zed.actor, applicationId)).toEqual({
      vouch: null,
      canVouch: false,
      from: null,
    });
    await expect(writeVouch(zed.actor, applicationId, VOUCH)).rejects.toMatchObject({
      code: 'not_found',
    });
    await writeVouch(ravi.actor, applicationId, VOUCH);
    await expect(writeVouch(priya.actor, applicationId, VOUCH)).rejects.toMatchObject({
      code: 'conflict',
    });
    expect(world.notices.at(-1)?.subject).toContain('A hiring team vouched for you');
    expect(world.notices.at(-1)?.body).not.toMatch(/Tidewater|plan/);
  });

  it('refuses a name, a way to reach somebody, the company unless ticked, and an unknown word', async () => {
    await pass();
    const write = (change: object) =>
      writeVouch(world.priya.actor, world.applicationId, { ...VOUCH, ...change });
    const candidate = (await getApplication(world.priya.actor, world.applicationId))!.candidateName;
    for (const line of [
      'Good.',
      `${candidate.split(' ')[0]} had a plan we could have started on.`,
      'Write to them at someone@example.com, a plan worth reading.',
      'The best plan we read at Tidewater this whole year, by far.',
    ]) {
      await expect(write({ line }), line).rejects.toMatchObject({ code: 'validation' });
    }
    await expect(write({ saw: ['is_tall'] })).rejects.toMatchObject({ code: 'validation' });
    await expect(write({ saw: [] })).rejects.toMatchObject({ code: 'validation' });
    await write({
      line: 'The best plan we read at Tidewater this whole year, by far.',
      mayNameCompany: true,
    });
  });

  it('shows only once the candidate says so, and can be taken off for good', async () => {
    await pass();
    await writeVouch(world.priya.actor, world.applicationId, VOUCH);
    const shown = async (names: string[] = []) =>
      (await listShownVouches([world.asha], new Map([[world.asha, names]]))).get(world.asha) ?? [];
    const [own] = await listOwnVouches(world.asha);
    expect(own).toMatchObject({ status: 'waiting', line: LINE });
    expect(await shown()).toEqual([]);
    const ben = await createTestUser('ben');
    await expect(decideVouch(ben, own!.id, 'show')).rejects.toMatchObject({ code: 'not_found' });
    await decideVouch(world.asha, own!.id, 'show');
    expect(await shown()).toEqual([
      {
        id: own!.id,
        kind: expect.stringMatching(/company/i),
        companyName: null,
        line: LINE,
        saw: ['good_plan', 'careful_facts'],
      },
    ]);
    // Words that name where they worked stay with the candidate and that team.
    expect((await shown(['Month Labs']))[0]?.line).toBeNull();
    await decideVouch(world.asha, own!.id, 'hide');
    expect(await shown()).toEqual([]);
    await decideVouch(world.asha, own!.id, 'remove');
    expect(await listOwnVouches(world.asha)).toEqual([]);
    expect(await q('SELECT line, saw, status FROM vouches')).toEqual([
      { line: '', saw: [], status: 'removed' },
    ]);
    await expect(decideVouch(world.asha, own!.id, 'show')).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(writeVouch(world.priya.actor, world.applicationId, VOUCH)).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('can be taken back by the team, and names the company only when ticked', async () => {
    await pass();
    await writeVouch(world.priya.actor, world.applicationId, { ...VOUCH, mayNameCompany: true });
    const [own] = await listOwnVouches(world.asha);
    await decideVouch(world.asha, own!.id, 'show');
    const shown = await listShownVouches([world.asha], new Map());
    expect(shown.get(world.asha)?.[0]?.companyName).toMatch(/Tidewater/);
    await expect(takeBackVouch(world.zed.actor, world.applicationId)).rejects.toMatchObject({
      code: 'not_found',
    });
    await takeBackVouch(world.ravi.actor, world.applicationId);
    expect(await listOwnVouches(world.asha)).toEqual([]);
  });

  it('stands on the preview and on applications to other teams, never on one’s own', async () => {
    const { asha, priya, zed, applicationId } = world;
    await pass();
    await writeVouch(priya.actor, applicationId, VOUCH);
    expect((await getFinding(asha)).card).not.toHaveProperty('vouches');
    const [own] = await listOwnVouches(asha);
    await decideVouch(asha, own!.id, 'show');
    expect((await getFinding(asha)).card?.vouches).toMatchObject([{ companyName: null }]);
    expect(await listVouchesOnApplication(priya.actor, applicationId)).toEqual([]);
    // As if another company had written it.
    await markCompanyReviewed(zed.companyId, true);
    await q('UPDATE vouches SET company_id = $1', [zed.companyId]);
    expect(await listVouchesOnApplication(priya.actor, applicationId)).toMatchObject([
      { line: LINE, companyName: null },
    ]);
    expect(await listVouchesOnApplication(zed.actor, applicationId)).toEqual([]);
  });
});

it('counts each loop by week, with nothing but numbers', async () => {
  const weeks = await listGrowthWeeks({ now: NOW });
  expect(weeks).toHaveLength(8);
  expect(weeks[0]?.start).toBe('2027-02-08');
  expect(Object.values(weeks[0]!).every((value, at) => at === 0 || value === 0)).toBe(true);
});
