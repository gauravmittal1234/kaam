import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { holdCompany, liftCompanyHold } from '@/modules/companies';
import * as interviews from '@/modules/interviews';
import * as offers from '@/modules/offers';
import { resetPorts } from '@/ports/registry';
import { setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import * as hiring from './index';

/**
 * Staff put a company on hold: its team is given nothing about an applicant and can write
 * nothing to one, whoever added the company. Tidewater here is a listed company, which the
 * old "take back" could not stop at all.
 */

const NOW = new Date('2026-12-26T07:00:00Z');
const now = { now: NOW };
const PROPOSAL = {
  slots: ['2026-12-28T10:30', '2026-12-29T15:00'],
  durationMinutes: 45,
  format: 'video',
  place: 'https://meet.example.test/abc',
  attendees: 'Priya Example',
  note: '',
};
const OFFER = {
  engagement: 'full_time',
  fixedYearly: 4_000_000,
  variableYearly: null,
  joiningBonus: null,
  esopText: '',
  rate: null,
  ratePeriod: null,
  lengthMonths: null,
  startDate: null,
  answerBy: null,
  note: '',
};

let world: ApplicationWorld;
let interviewId: number;
let offerId: number;
let noteId: number;

beforeEach(async () => {
  world = await setUpApplicationWorld();
  const { priya, applicationId } = world;
  noteId = (await hiring.addNote(priya.actor, applicationId, 'A private note', now)).noteId;
  await hiring.sendHiringMessage(priya.actor, applicationId, 'Hello from the team', now);
  ({ interviewId } = await interviews.proposeInterview(priya.actor, applicationId, PROPOSAL, now));
  const [slot] = (await interviews.listOwnInterviews(world.asha, now))[0]!.slots;
  await interviews.acceptSlot(world.asha, interviewId, slot!.id, now);
  await interviews.cancelAsCandidate(world.asha, interviewId, now);
  ({ offerId } = await offers.makeOffer(priya.actor, applicationId, OFFER, now));
  world.notices.length = 0;
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const hold = () => holdCompany(world.companyId, { reason: 'misuse', by: 'staff:100' }, now);
const refused = { code: 'forbidden', message: expect.stringMatching(/on hold/) };

/** Everything the hiring side can call that reads or changes what an applicant sent or is told. */
const APPLICANT_DATA: Record<string, () => Promise<unknown>> = {
  getApplication: () => hiring.getApplication(world.priya.actor, world.applicationId),
  listRoleApplications: () => hiring.listRoleApplications(world.priya.actor, world.roleId),
  moveStage: () => hiring.moveStage(world.priya.actor, world.applicationId, 'shortlisted', now),
  undoStageMove: () =>
    hiring.undoStageMove(world.priya.actor, world.applicationId, { from: 'new', to: 'offer' }, now),
  addNote: () => hiring.addNote(world.priya.actor, world.applicationId, 'Another note', now),
  changeNote: () =>
    hiring.changeNote(world.priya.actor, world.applicationId, noteId, 'New words', now),
  sendHiringMessage: () =>
    hiring.sendHiringMessage(world.priya.actor, world.applicationId, 'Hello again', now),
  markHiringThreadSeen: () =>
    hiring.markHiringThreadSeen(world.priya.actor, world.applicationId, now),
  readApplicationResume: () => hiring.readApplicationResume(world.priya.actor, world.applicationId),
  readApplicationVoice: () => hiring.readApplicationVoice(world.priya.actor, world.applicationId),
  listApplicants: () => hiring.listApplicants(world.priya.actor),
  countApplicantsThat: () => hiring.countApplicantsThat(world.priya.actor, {}),
  listConversations: () => hiring.listConversations(world.priya.actor),
  findForCompany: () => hiring.findForCompany(world.priya.actor, 'Asha'),
  getScorecards: () =>
    hiring.getScorecards(world.priya.actor, {
      applicationId: world.applicationId,
      roleId: world.roleId,
    }),
  listScorecards: () => hiring.listScorecards(world.priya.actor, [world.applicationId]),
  saveScorecard: () =>
    hiring.saveScorecard(world.priya.actor, world.applicationId, [], { isDone: true, ...now }),
  getComparison: () => hiring.getComparison(world.priya.actor, [world.applicationId]),
  setRoleCriteria: () =>
    hiring.setRoleCriteria(
      world.priya.actor,
      world.roleId,
      ['One thing', 'Two things', 'Three things'].map((name) => ({ name })),
      now,
    ),
  withReviewedCompany: () => hiring.withReviewedCompany(world.priya.actor, async () => 'done'),
  mayReadApplicants: () => hiring.mayReadApplicants(world.priya.actor),
  withCompanyApplication: () =>
    hiring.withCompanyApplication(world.priya.actor, world.applicationId, async () => 'done'),
  proposeInterview: () =>
    interviews.proposeInterview(world.priya.actor, world.applicationId, PROPOSAL, now),
  proposeNewTimes: () => interviews.proposeNewTimes(world.priya.actor, interviewId, PROPOSAL, now),
  updateDetails: () =>
    interviews.updateDetails(
      world.priya.actor,
      interviewId,
      { place: PROPOSAL.place, attendees: '', note: 'New' },
      now,
    ),
  cancelAsHiring: () => interviews.cancelAsHiring(world.priya.actor, interviewId, now),
  makeOffer: () => offers.makeOffer(world.priya.actor, world.applicationId, OFFER, now),
  withdrawOffer: () => offers.withdrawOffer(world.priya.actor, offerId, now),
};
/** The same, for reads that answer with nothing instead of refusing. */
const ANSWERS_EMPTY: Record<string, () => Promise<unknown>> = {
  listForApplication: () =>
    interviews.listForApplication(world.priya.actor, world.applicationId, now),
  listPlannedForCompany: () => interviews.listPlannedForCompany(world.priya.actor, now),
  listUpcomingForCompany: () => interviews.listUpcomingForCompany(world.priya.actor, now),
  listTeamBusy: () => interviews.listTeamBusy(world.priya.actor, now),
  getCalendarFile: () =>
    interviews.getCalendarFile({ kind: 'hiring', actor: world.priya.actor }, interviewId),
  listArrivals: async () => [...(await hiring.listArrivals(world.priya.actor, now)).values()],
  listOffersForApplication: () =>
    offers.listOffersForApplication(world.priya.actor, world.applicationId, now),
};
/** Counts for the badges, which every hiring screen asks for. */
const COUNTS: Record<string, () => Promise<unknown>> = {
  countHiringWaiting: () => hiring.countHiringWaiting(world.priya.actor),
};
/** Reads of the company's own roles, whose counts come from applications. */
const ROLES: Record<string, () => Promise<unknown>> = {
  getHiringHome: () => hiring.getHiringHome(world.priya.actor),
  listCompanyRoles: () => hiring.listCompanyRoles(world.priya.actor),
  getCompanyRole: () => hiring.getCompanyRole(world.priya.actor, world.roleId),
};
/** Takes a hiring actor and touches no applicant: the company's own people and postings. */
const NOT_ABOUT_APPLICANTS = [
  'addCompanyWebsite',
  'getRoleCriteria',
  'leaveCompany',
  'letColleagueBack',
  'listRemovedColleagues',
  'removeColleague',
  'listTeam',
  'postRole',
  'saveCompanyFacts',
  'setRoleOpen',
  'updatePostedRole',
];

describe('a company on hold', () => {
  it('cannot put a website on record', async () => {
    await hold();
    await expect(hiring.addCompanyWebsite(world.priya.actor)).rejects.toMatchObject(refused);
  });

  it('cannot change what candidates read about it', async () => {
    await hold();
    const facts = { about: 'New words', industry: '', fundingStage: '', sizeBand: '' };
    await expect(hiring.saveCompanyFacts(world.priya.actor, facts)).rejects.toMatchObject(refused);
  });

  it('is tested for every function that takes a hiring user', () => {
    const takesActor = [hiring, interviews, offers].flatMap((module) =>
      Object.entries(module)
        .filter(
          ([, value]) =>
            typeof value === 'function' && /^[^{]*?\((actor|reader)\b/.test(value.toString()),
        )
        .map(([name]) => name),
    );
    expect(takesActor.sort()).toEqual(
      [
        ...Object.keys(APPLICANT_DATA),
        ...Object.keys(ANSWERS_EMPTY),
        ...Object.keys(COUNTS),
        ...Object.keys(ROLES),
        ...NOT_ABOUT_APPLICANTS,
      ].sort(),
    );
  });

  it.each(Object.keys(APPLICANT_DATA))('%s is refused, and nothing changes', async (name) => {
    await hold();
    const before = await snapshot();
    await expect(APPLICANT_DATA[name]!()).rejects.toMatchObject(refused);
    expect(await snapshot()).toEqual(before);
    expect(world.notices).toEqual([]);
  });

  it.each(Object.keys(ANSWERS_EMPTY))('%s answers with nothing', async (name) => {
    await hold();
    expect((await ANSWERS_EMPTY[name]!()) ?? []).toEqual([]);
  });

  it.each(Object.keys(COUNTS))('%s counts nothing', async (name) => {
    await hiring.sendCandidateMessage(world.asha, world.applicationId, 'My reply', now);
    expect(await COUNTS[name]!()).toMatchObject({ messages: 1 });
    await hold();
    expect(await COUNTS[name]!()).toEqual({ applicants: 0, messages: 0 });
  });

  it.each(Object.keys(ROLES))('%s counts and names no applicant', async (name) => {
    expect(JSON.stringify(await ROLES[name]!())).toMatch(/"total":1/);
    await hold();
    const text = JSON.stringify(await ROLES[name]!());
    expect(text).toMatch(/"total":0/);
    expect(text).not.toMatch(/"total":[1-9]|Asha/);
  });

  it('can still close an application, and in no other way end it', async () => {
    await hold();
    const { actor } = world.priya;
    await expect(hiring.moveStage(actor, world.applicationId, 'hired', now)).rejects.toMatchObject(
      refused,
    );
    await hiring.moveStage(actor, world.applicationId, 'not_moving_forward', now);
    const { rows } = await getPool().query('SELECT stage FROM applications');
    expect(rows).toEqual([{ stage: 'not_moving_forward' }]);
  });

  it('cannot post, edit or reopen a role, and can close one', async () => {
    const { actor } = world.priya;
    const role = {
      title: 'Engineer (fictional)',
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
    const { roleId } = await hiring.postRole(actor, role, now);
    await hold();
    await expect(hiring.postRole(actor, role, now)).rejects.toMatchObject(refused);
    await expect(hiring.updatePostedRole(actor, roleId, role, now)).rejects.toMatchObject(refused);
    await hiring.setRoleOpen(actor, roleId, false, now);
    await expect(hiring.setRoleOpen(actor, roleId, true, now)).rejects.toMatchObject(refused);
  });

  it('is told so, and is not told it waits for a review', async () => {
    await hold();
    const account = await hiring.getHiringAccount(world.priya.user, now);
    expect(account.company).toMatchObject({ isOnHold: true, isReviewed: false });
  });

  it('gets nothing from a candidate either, who is told in neutral words', async () => {
    await hold();
    await expect(
      hiring.sendCandidateMessage(world.asha, world.applicationId, 'My reply', now),
    ).rejects.toMatchObject({ code: 'conflict', message: expect.stringMatching(/on hold/) });
    const thread = await hiring.getOwnThread(world.asha, world.applicationId);
    expect(thread).toMatchObject({ canReply: false, isOnHold: true });
    expect(await hiring.getOwnApplicationForPitch(world.asha, world.pitchId)).toMatchObject({
      isOnHold: true,
    });
  });

  it('has everything back once the hold is lifted', async () => {
    await hold();
    await liftCompanyHold(world.companyId, { by: 'staff:100' }, now);
    const application = await hiring.getApplication(world.priya.actor, world.applicationId);
    expect(application?.notes).toHaveLength(1);
    await APPLICANT_DATA.sendHiringMessage!();
    await hiring.sendCandidateMessage(world.asha, world.applicationId, 'My reply', now);
  });

  it('does not stop another company', async () => {
    await holdCompany(world.zed.companyId, { reason: 'other', by: 'staff:100' }, now);
    expect(await APPLICANT_DATA.getApplication!()).not.toBeNull();
  });

  it('never has a message slip in beside the hold', async () => {
    await Promise.allSettled([APPLICANT_DATA.sendHiringMessage!(), hold()]);
    const { rows } = await getPool().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM application_messages',
    );
    await expect(APPLICANT_DATA.sendHiringMessage!()).rejects.toMatchObject(refused);
    const after = await getPool().query('SELECT count(*)::int AS n FROM application_messages');
    expect(after.rows).toEqual(rows);
  });
});

async function snapshot() {
  const { rows } = await getPool().query(`SELECT
    (SELECT json_agg(a ORDER BY id) FROM applications a) AS applications,
    (SELECT json_agg(m ORDER BY id) FROM application_messages m) AS messages,
    (SELECT count(*) FROM application_notes) AS notes,
    (SELECT json_agg(i ORDER BY id) FROM interviews i) AS interviews,
    (SELECT json_agg(o ORDER BY id) FROM offers o) AS offers`);
  return rows[0];
}
