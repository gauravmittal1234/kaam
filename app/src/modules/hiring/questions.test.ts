import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/worker/handlers';
import { closeDb, getPool } from '@/lib/db';
import { deleteAccount, requestDeletionCode } from '@/modules/account-deletion';
import { eraseClosedAccount } from '@/modules/account-deletion/erase';
import { recomputeMatchesForUser } from '@/modules/matching';
import { runPitchGeneration, startPitch } from '@/modules/pitch';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { captureNotices, codeIn, loadUser } from '@/test/hiring';
import { setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { claimsFrom, latestRunId, POSTING, verdictsFrom } from '@/test/pitch';
import { getApplication } from './applications';
import { listApplicants } from './inbox';
import { applyThroughRolish, getApplyPreview } from './intake';
import { NOT_NARROWED } from './narrow';
import type { QuestionInput } from './question-rules';
import { loadAnswers, loadCompanyQuestions, loadRoleQuestions } from './questions';
import { getCompanyRole, postRole, updatePostedRole } from './roles';
import { suggestAnswer } from './suggest-answer';

const OFFICE: QuestionInput = {
  kind: 'yes_no',
  prompt: 'Can you work from our Bengaluru office three days a week?',
  options: [],
  isRequired: true,
};
const DAYS: QuestionInput = {
  kind: 'number',
  prompt: 'In how many days could you start?',
  options: [],
  isRequired: true,
};
const HOW: QuestionInput = {
  kind: 'choice',
  prompt: 'How do you like to work?',
  options: ['On my own', 'With others'],
  isRequired: false,
};
const role = (questions?: unknown, change = {}) => ({
  title: 'Senior Product Manager, Payments Checkout',
  workMode: 'onsite',
  location: 'Bengaluru',
  description: POSTING,
  skills: ['Payments'],
  experienceMinYears: null,
  experienceMaxYears: null,
  payMinInr: null,
  payMaxInr: null,
  applyMethod: 'kaam',
  applyLink: null,
  questions,
  ...change,
});

let world: ApplicationWorld;
beforeEach(async () => {
  world = await setUpApplicationWorld();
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

async function pitchFor(roleId: number): Promise<{ pitchId: number; fingerprint: string }> {
  await recomputeMatchesForUser(world.asha, { explain: false });
  const { pitchId } = await startPitch(world.asha, roleId);
  world.llm.script(world.draft(), claimsFrom(), verdictsFrom());
  await runPitchGeneration(pitchId, await latestRunId(pitchId));
  const preview = await getApplyPreview(world.asha, pitchId);
  return { pitchId, fingerprint: preview?.fingerprint as string };
}
const idsOf = async (roleId: number) => (await loadRoleQuestions(roleId)).map(({ id }) => id);

describe('questions on a role', () => {
  it('are saved with it, in order, and refused with a plain reason', async () => {
    await expect(
      postRole(world.priya.actor, role([{ ...OFFICE, prompt: 'What is your religion?' }])),
    ).rejects.toMatchObject({
      code: 'validation',
      message: expect.stringMatching(/^Question 1: You cannot ask about religion/),
    });
    await expect(
      postRole(world.priya.actor, role(Array.from({ length: 6 }, () => OFFICE))),
    ).rejects.toMatchObject({ message: 'Ask at most 5 questions.' });
    const { roleId } = await postRole(world.priya.actor, role([OFFICE, DAYS]));
    expect(await loadRoleQuestions(roleId)).toEqual([
      { id: expect.any(Number), ...OFFICE },
      { id: expect.any(Number), ...DAYS },
    ]);
  });

  it('keep who they are when nothing about them changed, and stay when not mentioned', async () => {
    const { roleId } = await postRole(world.priya.actor, role([OFFICE, DAYS]));
    const [office, days] = await idsOf(roleId);
    await updatePostedRole(world.priya.actor, roleId, role([DAYS, HOW, OFFICE]));
    expect(await idsOf(roleId)).toEqual([days, expect.any(Number), office]);
    await updatePostedRole(world.priya.actor, roleId, role(undefined));
    expect(await idsOf(roleId)).toHaveLength(3);
    await updatePostedRole(world.priya.actor, roleId, role([{ ...DAYS, isRequired: false }]));
    expect(await idsOf(roleId)).not.toContain(days);
    expect(await idsOf(roleId)).toHaveLength(1);
  });

  it('belong to their company: another one can neither change nor read them', async () => {
    const { roleId } = await postRole(world.priya.actor, role([OFFICE]));
    await expect(updatePostedRole(world.zed.actor, roleId, role([DAYS]))).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await loadCompanyQuestions(world.zed.companyId, roleId)).toEqual([]);
    expect(await getCompanyRole(world.zed.actor, roleId)).toBeNull();
    expect((await getCompanyRole(world.ravi.actor, roleId))?.posted?.questions).toHaveLength(1);
  });
});

describe('answers', () => {
  it('go with the application, show on it and can be found by, for that company only', async () => {
    const { roleId } = await postRole(world.priya.actor, role([OFFICE, DAYS, HOW]));
    const [office = 0, days = 0] = await idsOf(roleId);
    const { pitchId, fingerprint } = await pitchFor(roleId);
    const { applicationId } = await applyThroughRolish(world.asha, pitchId, fingerprint, {
      answers: [
        { questionId: office, answer: 'no' },
        { questionId: days, answer: '045' },
      ],
    });
    const seen = await getApplication(world.ravi.actor, applicationId);
    expect(seen?.answers).toEqual([
      { questionId: office, kind: 'yes_no', prompt: OFFICE.prompt, answer: 'no' },
      { questionId: days, kind: 'number', prompt: DAYS.prompt, answer: '45' },
    ]);
    // A "no" to a question that must be answered turns nobody away.
    expect(seen?.stage).toBe('new');

    const found = (questionId: number, value: string) =>
      listApplicants(world.priya.actor, {
        roleId,
        narrowing: { ...NOT_NARROWED, answer: { questionId, value } },
      }).then((list) => list.items.length);
    expect(await found(office, 'no')).toBe(1);
    expect(await found(office, 'yes')).toBe(0);
    expect(await found(days, '30')).toBe(1);
    expect(await found(days, '60')).toBe(0);

    expect(await getApplication(world.zed.actor, applicationId)).toBeNull();
    expect((await loadAnswers({ companyId: world.zed.companyId }, [applicationId])).size).toBe(0);

    // A question taken off the role stays with who answered it.
    await updatePostedRole(world.priya.actor, roleId, role([HOW]));
    expect((await getApplication(world.priya.actor, applicationId))?.answers).toHaveLength(2);

    await eraseAsha();
    const { rows } = await getPool().query('SELECT 1 FROM application_answers');
    expect(rows).toEqual([]);
  });

  it('must fit the questions as they are now, or nothing is sent', async () => {
    const { roleId } = await postRole(world.priya.actor, role([OFFICE, DAYS]));
    const [office = 0, days = 0] = await idsOf(roleId);
    const { pitchId, fingerprint } = await pitchFor(roleId);
    const apply = (...answers: [number, string][]) =>
      applyThroughRolish(world.asha, pitchId, fingerprint, {
        answers: answers.map(([questionId, answer]) => ({ questionId, answer })),
      });
    await expect(apply()).rejects.toMatchObject({ code: 'conflict' });
    await expect(apply([office, 'yes'], [days, ''])).rejects.toMatchObject({ code: 'validation' });
    await expect(apply([office, 'maybe'], [days, '3'])).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(apply([office, 'yes'], [days, 'soon'])).rejects.toMatchObject({
      code: 'validation',
    });
    await updatePostedRole(world.priya.actor, roleId, role([HOW]));
    await expect(apply([office, 'yes'], [days, '3'])).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/changed its questions/),
    });
    const { rows } = await getPool().query('SELECT 1 FROM applications WHERE role_id = $1', [
      roleId,
    ]);
    expect(rows).toEqual([]);
  });
});

describe('an answer from their own profile', () => {
  it('is offered only where the profile says it, with where it is from, and never as a no', async () => {
    const profile = await getConfirmedProfile(world.asha);
    const preferences = await getPreferences(world.asha);
    if (!profile || !preferences) throw new Error('The sample candidate has no profile.');
    const facts = { profile, preferences: { ...preferences, noticePeriodDays: 60 } };
    const ask = (question: QuestionInput, change = {}) =>
      suggestAnswer({ id: 1, ...question }, 'Senior Product Manager', { ...facts, ...change });
    expect(ask(DAYS)).toEqual({ answer: '60', from: 'the notice on your preferences' });
    expect(ask(DAYS, { preferences: { ...facts.preferences, noticePeriodDays: null } })).toBeNull();
    const skill = profile.skills[0]?.name ?? '';
    expect(ask({ ...OFFICE, prompt: `Have you worked with ${skill}?` })).toMatchObject({
      answer: 'yes',
    });
    expect(ask({ ...OFFICE, prompt: 'Have you worked with Kubernetes?' })).toBeNull();
    expect(ask(OFFICE)).toBeNull();
  });
});
