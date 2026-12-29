import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/worker/handlers';
import { closeDb, getPool } from '@/lib/db';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';
import { eraseClosedAccount } from '@/modules/account-deletion/erase';
import { resetPorts } from '@/ports/registry';
import { captureNotices, codeIn, loadUser } from '@/test/hiring';
import { putOnHold, setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { createTestUser } from '@/test/users';
import { getOwnApplicationForPitch } from './candidate';
import { getComparison } from './compare';
import { postRole } from './roles';
import {
  getRoleCriteria,
  getScorecards,
  listScorecards,
  saveScorecard,
  setRoleCriteria,
} from './scorecards';

const LOOK_FOR = [
  { name: 'Knows payments', hint: 'Explains a failed payment end to end' },
  { name: 'Writes clearly', hint: '' },
  { name: 'Finishes things', hint: '' },
];
let world: ApplicationWorld;
let ids: number[];
beforeEach(async () => {
  world = await setUpApplicationWorld();
  await setRoleCriteria(world.priya.actor, world.roleId, LOOK_FOR);
  ids = (await getRoleCriteria(world.priya.actor, world.roleId)).criteria.map(({ id }) => id);
});
/** As the account page does it, and then the erasing that follows. */
async function eraseAsha() {
  const user = await loadUser(world.asha);
  const seen = captureNotices();
  await requestDeletionCode(user);
  await deleteAccount(user, codeIn(seen.at(-1)));
  await eraseClosedAccount(world.asha);
}
afterEach(() => resetPorts());
afterAll(() => closeDb());

const place = () => ({ applicationId: world.applicationId, roleId: world.roleId });
const card = (words: string, ...scores: (number | null)[]) =>
  ids.map((criterionId, index) => ({
    criterionId,
    score: scores[index] ?? null,
    evidence: scores[index] ? `${words} evidence ${index}` : '',
  }));
const give = (who: 'priya' | 'ravi', scores: unknown, isDone = true) =>
  saveScorecard(world[who].actor, world.applicationId, scores, { isDone });

describe('what a team looks for', () => {
  it('is three to six things about the work, changed until somebody has scored', async () => {
    const set = (criteria: unknown) => setRoleCriteria(world.ravi.actor, world.roleId, criteria);
    await expect(set(LOOK_FOR.slice(0, 2))).rejects.toMatchObject({ code: 'validation' });
    await expect(set([...LOOK_FOR, { name: 'Marital status', hint: '' }])).rejects.toMatchObject({
      message: expect.stringMatching(/cannot score marriage/),
    });
    await set([LOOK_FOR[2], LOOK_FOR[0], { name: 'Asks why', hint: '' }]);
    const { criteria, isLocked } = await getRoleCriteria(world.priya.actor, world.roleId);
    expect(isLocked).toBe(false);
    expect(criteria.map(({ id }) => id)).toEqual([ids[2], ids[0], expect.any(Number)]);
    ids = criteria.map(({ id }) => id);
    await give('priya', card('Priya', 3));
    await expect(set(LOOK_FOR)).rejects.toMatchObject({ code: 'conflict' });
    expect((await getRoleCriteria(world.ravi.actor, world.roleId)).isLocked).toBe(true);
  });
});

describe('scoring on your own first', () => {
  it('tells nobody what others said, or who they are, until their own card is in', async () => {
    await give('priya', card('Priya secret', 4, 2, 3));
    const before = await getScorecards(world.ravi.actor, place());
    expect(before).toMatchObject({ own: null, othersIn: 1, others: [] });
    expect(JSON.stringify(before)).not.toMatch(/Priya/);
    // A draft of their own opens nothing.
    await give('ravi', card('Ravi', 1), false);
    const drafting = await getScorecards(world.ravi.actor, place());
    expect(JSON.stringify(drafting)).not.toMatch(/Priya/);
    expect(
      JSON.stringify([...(await listScorecards(world.ravi.actor, [world.applicationId]))]),
    ).not.toMatch(/Priya/);

    await give('ravi', card('Ravi', 1, 2));
    const after = await getScorecards(world.ravi.actor, place());
    expect(after.others).toEqual([
      expect.objectContaining({ authorName: 'Priya Example', isYou: false }),
    ]);
    expect(after.others[0]?.scores[0]).toMatchObject({ score: 4, evidence: expect.any(String) });
  });

  it('never shows a draft to anybody but its author, or counts it', async () => {
    await give('priya', card('Unfinished', 2), false);
    await give('ravi', card('Ravi', 3));
    expect(await getScorecards(world.ravi.actor, place())).toMatchObject({
      othersIn: 0,
      others: [],
    });
    expect((await getScorecards(world.priya.actor, place())).own?.scores[0]?.score).toBe(2);
  });

  it('asks what a score rests on, and lets a card stand once it is in', async () => {
    const bare = ids.map((criterionId) => ({ criterionId, score: 3, evidence: '' }));
    await expect(give('priya', bare)).rejects.toMatchObject({ code: 'validation' });
    await expect(give('priya', card('Nothing'))).rejects.toMatchObject({ code: 'validation' });
    await expect(
      give('priya', [{ criterionId: 999_999, score: 3, evidence: 'Another role entirely' }]),
    ).rejects.toMatchObject({ code: 'conflict' });
    await give('priya', card('Priya', 3));
    await expect(give('priya', card('Priya', 1))).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('scores are the team’s own', () => {
  it('no other company can read, score or set them', async () => {
    await give('priya', card('Priya', 4, 4, 4));
    const zed = world.zed.actor;
    expect(await getRoleCriteria(zed, world.roleId)).toEqual({ criteria: [], isLocked: false });
    expect(await getScorecards(zed, place())).toEqual({
      criteria: [],
      own: null,
      othersIn: 0,
      others: [],
    });
    expect((await listScorecards(zed, [world.applicationId])).get(world.applicationId)).toEqual({
      own: null,
      othersIn: 0,
      others: [],
    });
    await expect(
      saveScorecard(zed, world.applicationId, card('Zed', 1), { isDone: true }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(setRoleCriteria(zed, world.roleId, LOOK_FOR)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('a candidate is shown none of it, and scoring moves nobody', async () => {
    await give('priya', card('Priya private', 1, 1, 1));
    const own = await getOwnApplicationForPitch(world.asha, world.pitchId);
    expect(JSON.stringify(own)).not.toMatch(/private|score/i);
    const { rows } = await getPool().query('SELECT stage FROM applications');
    expect(rows).toEqual([{ stage: 'new' }]);
  });

  it('closes with a company on hold, and is erased with the candidate', async () => {
    await give('priya', card('Priya', 4));
    await putOnHold(world.priya);
    await expect(getScorecards(world.priya.actor, place())).rejects.toMatchObject({
      code: 'forbidden',
    });
    await eraseAsha();
    const { rows } = await getPool().query(
      `SELECT (SELECT count(*) FROM application_scorecards)::int AS cards,
              (SELECT count(*) FROM application_scores)::int AS scores`,
    );
    expect(rows).toEqual([{ cards: 0, scores: 0 }]);
  });
});

/** Somebody else who applied, for the same role or for another of the same or another company. */
async function alsoApplied(name: string, roleId: number): Promise<number> {
  const userId = await createTestUser(name.toLowerCase());
  const { rows } = await getPool().query<{ id: number }>(
    `WITH pitch AS (
       INSERT INTO pitches (user_id, role_id, company_id, status, approved_at, approved_hash)
       SELECT $1, id, company_id, 'approved', now(), md5('x') || md5('y') FROM roles WHERE id = $2
       RETURNING id, user_id, role_id, company_id
     )
     INSERT INTO applications (role_id, company_id, candidate_user_id, pitch_id, source,
       candidate_name, email_subject, email_body, case_study_title, case_study_body, resume_body,
       content_hash)
     SELECT role_id, company_id, user_id, id, 'kaam_apply', $3, 'S', 'E', 'T', 'C', 'R',
       md5('x') || md5('y')
     FROM pitch RETURNING id`,
    [userId, roleId, name],
  );
  return rows[0]!.id;
}

describe('people side by side', () => {
  const POSTED = {
    title: 'Another role (fictional)',
    workMode: 'remote',
    location: 'India',
    description: 'A made-up role with enough words to be accepted here.',
    skills: [],
    experienceMinYears: null,
    experienceMaxYears: null,
    payMinInr: null,
    payMaxInr: null,
    applyMethod: 'kaam',
    applyLink: null,
  };

  it('holds only people who applied for the same role of the caller’s company', async () => {
    const second = await alsoApplied('Second', world.roleId);
    const other = await postRole(world.priya.actor, POSTED);
    const elsewhere = await alsoApplied('Elsewhere', other.roleId);
    const theirs = await postRole(world.zed.actor, POSTED);
    const foreign = await alsoApplied('Foreign', theirs.roleId);
    const all = [second, foreign, elsewhere, world.applicationId, 999_999];
    const found = await getComparison(world.priya.actor, all.slice(0, 4));
    // In the order they were picked, and nobody from another role or company.
    expect(found?.people.map(({ application }) => application.applicationId)).toEqual([
      second,
      world.applicationId,
    ]);
    expect(JSON.stringify(found)).not.toMatch(/Foreign|Elsewhere/);
    expect(await getComparison(world.priya.actor, [second])).toBeNull();
    expect(await getComparison(world.zed.actor, [second, world.applicationId])).toBeNull();
  });

  it('hides the others’ scores there too, until the caller’s own are in', async () => {
    const second = await alsoApplied('Second', world.roleId);
    await give('priya', card('Priya', 4, 4, 4));
    const ids = [world.applicationId, second];
    const before = await getComparison(world.ravi.actor, ids);
    expect(before?.people[0]?.desk).toMatchObject({ othersIn: 1, others: [] });
    expect(JSON.stringify(before)).not.toMatch(/"score":4/);
    await give('ravi', card('Ravi', 2));
    const after = await getComparison(world.ravi.actor, ids);
    expect(after?.people[0]?.desk.others).toHaveLength(1);
  });
});
