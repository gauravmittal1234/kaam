import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/worker/handlers';
import { closeDb, getPool } from '@/lib/db';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';
import { eraseClosedAccount } from '@/modules/account-deletion/erase';
import { saveFunnelGoals } from '@/modules/funnel';
import { moveStage } from '@/modules/hiring';
import { resetPorts } from '@/ports/registry';
import { setUpApplicationWorld } from '@/test/applications';
import { resetDatabase } from '@/test/db';
import { captureNotices, codeIn, loadUser } from '@/test/hiring';
import { sendPitch, setUpOutreachWorld } from '@/test/outreach';
import { createTestUser } from '@/test/users';
import {
  beginTour,
  candidateFactsOf,
  closeTip,
  finishPath,
  getCandidateGuide,
  getHiringGuide,
  hidePath,
  isPathHidden,
  listTips,
  showPath,
  showTipsAgain,
  skipTeam,
} from './index';

beforeEach(() => resetDatabase());
afterEach(() => resetPorts());
afterAll(() => closeDb());

const tipIds = async (userId: number) =>
  (await listTips(await loadUser(userId), candidateFactsOf(userId))).map((tip) => tip.id);

describe('the path of a candidate, from the records', () => {
  it('moves on when the pitch is really sent and the goal really saved', async () => {
    const world = await setUpOutreachWorld();
    const path = async () => (await getCandidateGuide(world.asha, true))!.path;
    expect(await path()).toMatchObject({ openId: 'send', done: 3 });
    await sendPitch(world);
    expect(await path()).toMatchObject({ openId: 'look', done: 4 });
    await saveFunnelGoals(world.asha, { weeklyGoal: 5 });
    expect(await path()).toMatchObject({ openId: 'look', done: 5 });
  });

  it('starts at the resume, for a new account', async () => {
    const userId = await createTestUser('fresh');
    expect((await getCandidateGuide(userId, false))?.path).toMatchObject({
      openId: 'resume',
      done: 0,
    });
  });

  it('can be put away and brought back, and is gone once finished', async () => {
    const userId = await createTestUser('hides');
    await hidePath(userId);
    expect(await getCandidateGuide(userId, true)).toBeNull();
    expect(await isPathHidden(userId)).toBe(true);
    await showPath(userId);
    expect(await getCandidateGuide(userId, true)).not.toBeNull();
    await finishPath(userId);
    expect(await getCandidateGuide(userId, true)).toBeNull();
    expect(await isPathHidden(userId)).toBe(false);
  });
});

describe('the path of a hiring team, from the records', () => {
  it('ticks an applicant who arrived, and an answer once there is one', async () => {
    const world = await setUpApplicationWorld();
    const { user, actor } = world.priya;
    const path = async () => (await getHiringGuide(user.id, actor))!.path;
    const state = async (id: string) => (await path()).steps.find((step) => step.id === id)?.state;
    expect(await state('applicant')).toBe('done');
    expect(await state('answer')).toBe('ready');
    // Ravi is at the same company.
    expect(await state('team')).toBe('done');
    await moveStage(actor, world.applicationId, 'shortlisted');
    expect(await state('answer')).toBe('done');
    // Another company sees nothing of it.
    const other = await getHiringGuide(world.zed.user.id, world.zed.actor);
    expect(other?.path).toMatchObject({ openId: 'role', done: 1 });
    await skipTeam(world.zed.user.id);
    const skipped = await getHiringGuide(world.zed.user.id, world.zed.actor);
    expect(skipped?.path.steps.at(-1)?.state).toBe('skipped');
  });
});

it('does not tick "First role" for roles read from the company’s own job board', async () => {
  const { priya } = await setUpApplicationWorld();
  const role = async () => {
    const guide = (await getHiringGuide(priya.user.id, priya.actor))!;
    return [guide.path.steps.find((step) => step.id === 'role')?.state, guide.facts.foundRoles];
  };
  const posted = await getPool().query<{ id: number }>(
    `SELECT id FROM roles WHERE company_id = $1 AND provider = 'kaam'`,
    [priya.actor.companyId],
  );
  const [, found] = await role();
  if (posted.rows.length > 0) expect((await role())[0]).toBe('done');
  await getPool().query(
    `UPDATE roles SET provider = 'greenhouse' WHERE company_id = $1 AND provider = 'kaam'`,
    [priya.actor.companyId],
  );
  expect(await role()).toEqual(['ready', Number(found) + posted.rows.length]);
});

describe('the tips of one person', () => {
  it('stay closed until they ask for them again, and closing twice is fine', async () => {
    const userId = await createTestUser('tips');
    const other = await createTestUser('other');
    expect(await tipIds(userId)).toContain('job-pitch');
    await closeTip(userId, 'job-pitch');
    await closeTip(userId, 'job-pitch');
    expect(await tipIds(userId)).not.toContain('job-pitch');
    expect(await tipIds(other)).toContain('job-pitch');
    await showTipsAgain(userId);
    expect(await tipIds(userId)).toContain('job-pitch');
  });

  it('refuses one that does not exist', async () => {
    const userId = await createTestUser('odd');
    await expect(closeTip(userId, 'made-up')).rejects.toThrow('no such tip');
    await expect(closeTip(userId, { id: 1 })).rejects.toThrow('no such tip');
  });

  it('are not for somebody who has been here for long', async () => {
    const userId = await createTestUser('old');
    await getPool().query(
      `UPDATE users SET created_at = now() - interval '40 days' WHERE id = $1`,
      [userId],
    );
    expect(await tipIds(userId)).toEqual([]);
    await showTipsAgain(userId);
    expect(await tipIds(userId)).toContain('job-pitch');
  });
});

it('erases what they said about the guide with the account', async () => {
  const userId = await createTestUser('leaves');
  const stays = await createTestUser('stays');
  await closeTip(userId, 'job-pitch');
  await closeTip(stays, 'job-pitch');
  for (const id of [userId, stays]) await beginTour({ id, kind: 'candidate' });
  const user = await loadUser(userId);
  const notices = captureNotices();
  await requestDeletionCode(user, { now: new Date() });
  await deleteAccount(user, codeIn(notices.at(-1)), { now: new Date() });
  await eraseClosedAccount(userId);
  const { rows } = await getPool().query('SELECT user_id FROM guide_marks');
  expect(new Set(rows.map((row) => row.user_id))).toEqual(new Set([stays]));
  const tours = await getPool().query('SELECT user_id FROM guide_tours');
  expect(tours.rows).toEqual([{ user_id: stays }]);
});
