import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import {
  getApplication,
  getOwnApplicationForPitch,
  getOwnThread,
  moveStage,
  sendCandidateMessage,
} from '@/modules/hiring';
import { getTrackerPitch, setStage } from '@/modules/outreach';
import { resetPorts } from '@/ports/registry';
import { setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { expectNoCandidatePay } from '@/test/hiring';
import { addCandidate } from '@/test/pitch';
import {
  acceptSlot,
  addOutsideInterview,
  askForOtherTimes,
  cancelAsCandidate,
  cancelAsHiring,
  getCalendarFile,
  joinOutsideInterview,
  listBookedInterviews,
  listForApplication,
  listOwnInterviews,
  listTeamBusy,
  listUpcomingForCompany,
  proposeInterview,
  proposeNewTimes,
  removeOutsideInterview,
  runInterviewUpkeep,
  sayHowItWent,
  updateDetails,
  updateOutsideInterview,
} from './index';

const NOW = new Date('2026-12-26T07:00:00Z');
const now = { now: NOW };
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
const PROPOSAL = {
  slots: ['2026-12-28T10:30', '2026-12-29T15:00'],
  durationMinutes: 45,
  format: 'video',
  place: 'https://meet.example.test/abc',
  attendees: 'Priya Example, Head of Product',
  note: 'We will walk through your case study.',
};
let world: ApplicationWorld;

beforeEach(async () => {
  world = await setUpApplicationWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const propose = async (input: object = {}) =>
  (await proposeInterview(world.priya.actor, world.applicationId, { ...PROPOSAL, ...input }, now))
    .interviewId;
const own = async (id: number, at = NOW) => {
  const found = (await listOwnInterviews(world.asha, { now: at })).find((each) => each.id === id);
  if (!found) throw new Error('No such interview.');
  return found;
};
const book = async (id: number, slot = 0) => {
  await acceptSlot(world.asha, id, (await own(id)).slots[slot]!.id, now);
};

describe('proposing times', () => {
  it('gives the candidate the times, and moves the application and the tracker to Interview', async () => {
    const id = await propose();
    expect(await own(id)).toMatchObject({
      source: 'rolish',
      status: 'proposed',
      companyName: 'Tidewater Pay (fictional)',
      durationMinutes: 45,
      format: 'video',
      place: 'https://meet.example.test/abc',
      attendees: 'Priya Example, Head of Product',
      note: 'We will walk through your case study.',
      startsAt: null,
      slots: [
        { startsAt: new Date('2026-12-28T05:00:00Z'), isPast: false },
        { startsAt: new Date('2026-12-29T09:30:00Z'), isPast: false },
      ],
    });
    expect((await getApplication(world.priya.actor, world.applicationId))?.stage).toBe('interview');
    expect((await getOwnApplicationForPitch(world.asha, world.pitchId))?.stage).toBe('interview');
    const tracker = await getTrackerPitch(world.asha, world.pitchId);
    expect(tracker?.stage).toBe('interview');
    expect(tracker?.timeline.map((event) => event.kind)).toContain('stage_followed');
    // Nothing that is still planned chases a company that is already talking to them.
    expect(tracker?.followUps.filter((each) => each.status === 'planned')).toEqual([]);
  });

  it('tells the candidate without naming the company, the role or anyone', async () => {
    await propose();
    expect(world.notices).toHaveLength(1);
    const text = `${world.notices[0]!.subject} ${world.notices[0]!.body}`;
    expect(text).toMatch(/interview/i);
    expect(text).not.toMatch(/tidewater|product manager|priya|case study|meet\.example/i);
  });

  it('lets the candidate write in the thread from then on', async () => {
    expect((await getOwnThread(world.asha, world.applicationId))?.canReply).toBe(false);
    await expect(
      sendCandidateMessage(world.asha, world.applicationId, 'Hello', now),
    ).rejects.toMatchObject({ code: 'conflict' });
    await propose();
    expect((await getOwnThread(world.asha, world.applicationId))?.canReply).toBe(true);
    expect((await getOwnApplicationForPitch(world.asha, world.pitchId))?.canReply).toBe(true);
    await sendCandidateMessage(world.asha, world.applicationId, 'Is it a panel?', now);
  });

  it('never moves a stage back, and leaves a stage the candidate closed alone', async () => {
    await moveStage(world.priya.actor, world.applicationId, 'offer', now);
    await setStage(world.asha, world.pitchId, 'withdrawn', now);
    await propose();
    expect((await getApplication(world.priya.actor, world.applicationId))?.stage).toBe('offer');
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('withdrawn');
  });

  it.each([
    [{ slots: [] }, /at least one time/],
    [{ slots: ['2026-12-26T12:45'] }, /an hour from now/],
    [{ slots: ['2027-06-28T10:30'] }, /90 days/],
    [{ slots: ['2026-02-30T10:30'] }, /date and time/],
    [{ slots: ['2026-12-28T10:30', '2026-12-28T10:30'] }, /twice/],
    [{ slots: [1, 2, 3, 4, 5, 6].map((day) => `2027-01-0${day}T10:00`) }, /5 times/],
    [{ durationMinutes: 7 }, /how long/i],
    [{ format: 'carrier pigeon' }, /how you will meet/i],
    [{ place: 'http://meet.example.test/abc' }, /https/],
    [{ place: 'https://meet.example.test@evil.example/' }, /https/],
    [{ format: 'onsite', place: '' }, /address/],
    [{ note: 'x'.repeat(1001) }, /1000/],
  ])('refuses %j', async (input, message) => {
    await expect(propose(input)).rejects.toMatchObject({
      code: 'validation',
      message: expect.stringMatching(message),
    });
  });

  it('allows a video interview whose link comes later, and adding it', async () => {
    const id = await propose({ place: '' });
    await book(id);
    await updateDetails(
      world.priya.actor,
      id,
      { place: 'https://meet.example.test/later', attendees: 'Ravi', note: '' },
      now,
    );
    expect(await own(id)).toMatchObject({
      status: 'booked',
      place: 'https://meet.example.test/later',
      attendees: 'Ravi',
    });
    expect(world.notices.at(-1)?.body).toMatch(/details/i);
  });

  it('has one open proposal at a time, even when two teammates press at once', async () => {
    const results = await Promise.allSettled([
      propose(),
      proposeInterview(world.ravi.actor, world.applicationId, PROPOSAL, now),
    ]);
    expect(results.map((each) => each.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(
      (results.find((each) => each.status === 'rejected') as PromiseRejectedResult).reason,
    ).toMatchObject({ code: 'conflict' });
  });

  it('is refused once the application is closed', async () => {
    await moveStage(world.priya.actor, world.applicationId, 'not_moving_forward', now);
    await expect(propose()).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('the candidate answers', () => {
  it('accepts a time, which both sides then see', async () => {
    const id = await propose();
    world.notices.length = 0;
    await book(id, 1);
    const at = {
      startsAt: new Date('2026-12-29T09:30:00Z'),
      endsAt: new Date('2026-12-29T10:15:00Z'),
    };
    expect(await own(id)).toMatchObject({ status: 'booked', ...at });
    expect(await listForApplication(world.ravi.actor, world.applicationId, now)).toMatchObject([
      { id, status: 'booked', ...at },
    ]);
    // The person who proposed it hears.
    expect(world.notices.map((notice) => notice.to)).toEqual(['priya.h@example.test']);
    expect(world.notices[0]!.body).not.toMatch(/asha/i);
  });

  it('cannot accept a time that has passed, is not on offer, or belongs to an earlier round', async () => {
    const id = await propose();
    const first = await own(id);
    await expect(
      acceptSlot(world.asha, id, first.slots[0]!.id, { now: new Date('2026-12-28T05:00:00Z') }),
    ).rejects.toMatchObject({ code: 'conflict' });
    await expect(acceptSlot(world.asha, id, 999_999, now)).rejects.toMatchObject({
      code: 'conflict',
    });
    await proposeNewTimes(world.priya.actor, id, { ...PROPOSAL, slots: ['2027-01-04T11:00'] }, now);
    await expect(acceptSlot(world.asha, id, first.slots[1]!.id, now)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/no longer/),
    });
  });

  it('asks for other times, and the team proposes again', async () => {
    const id = await propose();
    await askForOtherTimes(world.asha, id, 'After 5 pm on weekdays, please.', now);
    expect(await listForApplication(world.priya.actor, world.applicationId, now)).toMatchObject([
      { status: 'change_asked', changeNote: 'After 5 pm on weekdays, please.' },
    ]);
    await proposeNewTimes(world.ravi.actor, id, { ...PROPOSAL, slots: ['2027-01-04T17:30'] }, now);
    expect(await own(id)).toMatchObject({
      status: 'proposed',
      changeNote: '',
      slots: [{ startsAt: new Date('2027-01-04T12:00:00Z') }],
    });
  });

  it('gives up a booked time when they ask to move it', async () => {
    const id = await propose();
    await book(id);
    await askForOtherTimes(world.asha, id, 'I am travelling that day.', now);
    expect(await own(id)).toMatchObject({ status: 'change_asked', startsAt: null });
    // The time is free again for someone else.
    expect(await listUpcomingForCompany(world.priya.actor, now)).toEqual([]);
  });

  it('cannot change an interview that has started', async () => {
    const id = await propose();
    await book(id);
    const started = { now: new Date('2026-12-28T05:10:00Z') };
    for (const attempt of [
      () => askForOtherTimes(world.asha, id, 'Sorry', started),
      () => cancelAsCandidate(world.asha, id, started),
      () => cancelAsHiring(world.priya.actor, id, started),
      () =>
        proposeNewTimes(
          world.priya.actor,
          id,
          { ...PROPOSAL, slots: ['2027-01-04T17:30'] },
          started,
        ),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'conflict' });
    }
  });

  it('or either side cancels, once', async () => {
    const id = await propose();
    await book(id);
    world.notices.length = 0;
    await cancelAsCandidate(world.asha, id, now);
    expect(await own(id)).toMatchObject({ status: 'cancelled', cancelledBy: 'candidate' });
    expect(world.notices).toHaveLength(1);
    await expect(cancelAsHiring(world.priya.actor, id, now)).rejects.toMatchObject({
      code: 'conflict',
    });
    // Another can be proposed after that.
    const next = await propose();
    await cancelAsHiring(world.ravi.actor, next, now);
    expect(await own(next)).toMatchObject({ status: 'cancelled', cancelledBy: 'hiring' });
    expect(world.notices.at(-1)?.to).toBe('asha@example.test');
  });
});

describe('times under concurrency', () => {
  /** A second application to the same company, from another candidate. */
  async function secondApplication(): Promise<{ bela: number; applicationId: number }> {
    const bela = await addCandidate('bela');
    const { rows } = await getPool().query<{ id: number }>(
      `WITH p AS (INSERT INTO pitches (user_id, role_id, company_id, status)
         SELECT $1, role_id, company_id, 'needs_review' FROM pitches WHERE id = $2 RETURNING id, role_id, company_id)
       INSERT INTO applications (role_id, company_id, candidate_user_id, pitch_id, source, candidate_name,
         email_subject, email_body, case_study_body, resume_body, content_hash)
       SELECT role_id, company_id, $1, id, 'kaam_apply', 'Bela Example', 'Hello', 'Hello', 'Case', 'Resume',
         repeat('0', 64) FROM p RETURNING id`,
      [bela, world.pitchId],
    );
    return { bela, applicationId: rows[0]!.id };
  }

  it('gives one time to one candidate when two accept it together', async () => {
    const { bela, applicationId } = await secondApplication();
    const forAsha = await propose({ slots: ['2026-12-28T10:30'] });
    // Overlaps by fifteen minutes: not equal, and still not possible.
    const { interviewId: forBela } = await proposeInterview(
      world.priya.actor,
      applicationId,
      { ...PROPOSAL, slots: ['2026-12-28T11:00'], isOverlapMeant: true },
      now,
    );
    const belas = (await listOwnInterviews(bela, now))[0]!;
    const results = await Promise.allSettled([
      acceptSlot(world.asha, forAsha, (await own(forAsha)).slots[0]!.id, now),
      acceptSlot(bela, forBela, belas.slots[0]!.id, now),
    ]);
    expect(results.map((each) => each.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(
      (results.find((each) => each.status === 'rejected') as PromiseRejectedResult).reason,
    ).toMatchObject({ code: 'conflict', message: expect.stringMatching(/taken/) });
    expect(await listUpcomingForCompany(world.priya.actor, now)).toHaveLength(1);
  });

  it('says what a time runs into, and offers it only when that is meant', async () => {
    const { bela, applicationId } = await secondApplication();
    await propose({ slots: ['2026-12-28T10:30'] });
    const offer = (slots: string[], isOverlapMeant = false, actor = world.priya.actor) =>
      proposeInterview(actor, applicationId, { ...PROPOSAL, slots, isOverlapMeant }, now);
    expect(await listTeamBusy(world.ravi.actor, now)).toMatchObject([
      { kind: 'offered', from: '2026-12-28T10:30', to: '2026-12-28T11:15', isYours: false },
    ]);
    // A teammate is told as well.
    for (const actor of [world.priya.actor, world.ravi.actor]) {
      await expect(offer(['2026-12-28T11:00'], false, actor)).rejects.toMatchObject({
        code: 'conflict',
        message: expect.stringMatching(/offered to Asha/),
      });
    }
    expect(await listOwnInterviews(bela, now)).toEqual([]);
    const { interviewId } = await offer(['2026-12-28T11:15']);
    await expect(
      proposeNewTimes(
        world.priya.actor,
        interviewId,
        { ...PROPOSAL, slots: ['2026-12-28T10:45'] },
        now,
      ),
    ).rejects.toMatchObject({ code: 'conflict' });
    // Its own earlier times are not in its way.
    await proposeNewTimes(
      world.priya.actor,
      interviewId,
      { ...PROPOSAL, slots: ['2026-12-28T11:30'] },
      now,
    );
  });

  it('books two at one time when somebody else takes the second', async () => {
    const { bela, applicationId } = await secondApplication();
    await book(await propose({ slots: ['2026-12-28T10:30'] }));
    const input = { ...PROPOSAL, slots: ['2026-12-28T10:30'] };
    await expect(
      proposeInterview(world.priya.actor, applicationId, input, now),
    ).rejects.toMatchObject({ message: expect.stringMatching(/booked with Asha/) });
    const { interviewId } = await proposeInterview(
      world.priya.actor,
      applicationId,
      { ...input, isOverlapMeant: true },
      now,
    );
    const slot = (await listOwnInterviews(bela, now))[0]!.slots[0]!;
    await acceptSlot(bela, interviewId, slot.id, now);
    expect(await listUpcomingForCompany(world.priya.actor, now)).toHaveLength(2);
    expect((await listTeamBusy(world.priya.actor, now)).map((each) => each.kind)).toEqual([
      'booked',
      'booked',
    ]);
  });

  it('lets two teammates each hold one at the same time, and back-to-back ones', async () => {
    const { bela, applicationId } = await secondApplication();
    await book(await propose({ slots: ['2026-12-28T10:30'] }));
    const { interviewId } = await proposeInterview(
      world.priya.actor,
      applicationId,
      { ...PROPOSAL, slots: ['2026-12-28T11:15'] },
      now,
    );
    const slot = (await listOwnInterviews(bela, now))[0]!.slots[0]!;
    await acceptSlot(bela, interviewId, slot.id, now);
    expect(await listUpcomingForCompany(world.ravi.actor, now)).toHaveLength(2);
  });

  it('ends in one state when accepting and cancelling meet', async () => {
    const id = await propose();
    const slot = (await own(id)).slots[0]!.id;
    await Promise.allSettled([
      acceptSlot(world.asha, id, slot, now),
      cancelAsHiring(world.priya.actor, id, now),
    ]);
    // Cancelling always wins in the end: it either came second, or made accepting fail.
    expect(await own(id)).toMatchObject({ status: 'cancelled' });
  });

  it('takes a double click on Accept as one', async () => {
    const id = await propose();
    const slot = (await own(id)).slots[0]!.id;
    world.notices.length = 0;
    await Promise.all([
      acceptSlot(world.asha, id, slot, now),
      acceptSlot(world.asha, id, slot, now),
    ]);
    expect(world.notices).toHaveLength(1);
  });
});

describe('who may touch an interview', () => {
  it('keeps another company out of everything', async () => {
    const id = await propose();
    const { actor } = world.zed;
    expect(await listForApplication(actor, world.applicationId, now)).toEqual([]);
    expect(await listUpcomingForCompany(actor, now)).toEqual([]);
    expect(await getCalendarFile({ kind: 'hiring', actor }, id)).toBeNull();
    for (const attempt of [
      () => proposeInterview(actor, world.applicationId, PROPOSAL, now),
      () => proposeNewTimes(actor, id, PROPOSAL, now),
      () => updateDetails(actor, id, { place: '', attendees: '', note: '' }, now),
      () => cancelAsHiring(actor, id, now),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'not_found' });
    }
  });

  it('keeps another candidate out of everything', async () => {
    const id = await propose();
    const slot = (await own(id)).slots[0]!.id;
    const bela = await addCandidate('bela');
    expect(await listOwnInterviews(bela, now)).toEqual([]);
    expect(await listBookedInterviews(bela)).toEqual([]);
    expect(await getCalendarFile({ kind: 'candidate', userId: bela }, id)).toBeNull();
    for (const attempt of [
      () => acceptSlot(bela, id, slot, now),
      () => askForOtherTimes(bela, id, 'Mine now', now),
      () => cancelAsCandidate(bela, id, now),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'not_found' });
    }
  });

  it.each([
    [
      'whose work-email check lapsed',
      () =>
        getPool().query('UPDATE users SET is_work_email_verified = false WHERE id = $1', [
          world.priya.user.id,
        ]),
    ],
    [
      'who moved to another company',
      () =>
        getPool().query('UPDATE users SET company_id = $2 WHERE id = $1', [
          world.priya.user.id,
          world.zed.companyId,
        ]),
    ],
    [
      'at a company that is not reviewed',
      () =>
        getPool().query(
          'UPDATE companies SET created_by_user_id = $2, reviewed_at = NULL WHERE id = $1',
          [world.priya.companyId, world.priya.user.id],
        ),
    ],
  ])('stops a hiring user %s, even with a page already open', async (_who, change) => {
    const id = await propose();
    await change();
    await expect(cancelAsHiring(world.priya.actor, id, now)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      proposeNewTimes(world.priya.actor, id, { ...PROPOSAL, slots: ['2027-01-04T17:30'] }, now),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('gives the hiring side nothing about the candidate’s pay', async () => {
    await book(await propose());
    expectNoCandidatePay(await listForApplication(world.priya.actor, world.applicationId, now));
    expectNoCandidatePay(await listUpcomingForCompany(world.priya.actor, now));
  });
});

describe('interviews arranged elsewhere', () => {
  const OUTSIDE = {
    companyName: 'Orchard Labs (fictional)',
    roleTitle: 'Group Product Manager',
    startsAt: '2027-01-05T16:00',
    durationMinutes: 60,
    format: 'phone',
    place: '',
    attendees: '',
    note: 'Ask about the team.',
  };

  it('can take a full day, which a team cannot propose', async () => {
    const day = { ...OUTSIDE, durationMinutes: 480 };
    const { interviewId } = await addOutsideInterview(world.asha, day, now);
    const [mine] = (await listOwnInterviews(world.asha, now)).filter(
      ({ id }) => id === interviewId,
    );
    expect(mine!.endsAt!.getTime() - mine!.startsAt!.getTime()).toBe(8 * 3_600_000);
    await expect(
      addOutsideInterview(world.asha, { ...OUTSIDE, durationMinutes: 600 }, now),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      proposeInterview(
        world.priya.actor,
        world.applicationId,
        { ...PROPOSAL, durationMinutes: 480 },
        now,
      ),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('are the candidate’s own: added, changed, removed, and never seen by a company', async () => {
    const { interviewId } = await addOutsideInterview(world.asha, OUTSIDE, now);
    expect(await own(interviewId)).toMatchObject({
      source: 'outside',
      status: 'booked',
      companyName: 'Orchard Labs (fictional)',
      startsAt: new Date('2027-01-05T10:30:00Z'),
    });
    await updateOutsideInterview(
      world.asha,
      interviewId,
      { ...OUTSIDE, startsAt: '2027-01-06T16:00' },
      now,
    );
    expect((await own(interviewId)).startsAt).toEqual(new Date('2027-01-06T10:30:00Z'));
    expect(await listUpcomingForCompany(world.priya.actor, now)).toEqual([]);
    const bela = await addCandidate('bela');
    await expect(removeOutsideInterview(bela, interviewId)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(updateOutsideInterview(bela, interviewId, OUTSIDE, now)).rejects.toMatchObject({
      code: 'not_found',
    });
    await removeOutsideInterview(world.asha, interviewId);
    expect(await listOwnInterviews(world.asha, now)).toEqual([]);
  });

  it('take how it went once they are over, from the candidate alone', async () => {
    const { interviewId } = await addOutsideInterview(world.asha, OUTSIDE, now);
    const missing = { code: 'not_found' };
    await expect(sayHowItWent(world.asha, interviewId, 'moved_on', now)).rejects.toMatchObject(
      missing,
    );
    const after = { now: new Date('2027-01-05T12:00:00Z') };
    const bela = await addCandidate('bela');
    await expect(sayHowItWent(bela, interviewId, 'moved_on', after)).rejects.toMatchObject(missing);
    expect(await sayHowItWent(world.asha, interviewId, 'moved_on', after)).toEqual({
      pitchId: null,
    });
    expect((await own(interviewId, after.now)).outcome).toBe('moved_on');
  });

  it('raise the calendar sequence with every edit, so a calendar takes the new time', async () => {
    const { interviewId } = await addOutsideInterview(world.asha, OUTSIDE, now);
    const reader = { kind: 'candidate', userId: world.asha } as const;
    const sequence = async () =>
      Number(/SEQUENCE:(\d+)/.exec((await getCalendarFile(reader, interviewId)) ?? '')?.[1]);
    const first = await sequence();
    for (const day of ['06', '07']) {
      const edit = { ...OUTSIDE, startsAt: `2027-01-${day}T16:00` };
      await updateOutsideInterview(world.asha, interviewId, edit, now);
    }
    expect(await sequence()).toBe(first + 2);
  });

  it('can belong to one of their pitches, and to nobody else’s', async () => {
    const { interviewId } = await addOutsideInterview(
      world.asha,
      { ...OUTSIDE, pitchId: world.pitchId },
      now,
    );
    // The names come from the pitch, not from what was typed.
    expect(await own(interviewId)).toMatchObject({
      pitchId: world.pitchId,
      companyName: 'Tidewater Pay (fictional)',
    });
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('interview');
    expect(await listForApplication(world.priya.actor, world.applicationId, now)).toEqual([]);
    const bela = await addCandidate('bela');
    await expect(
      addOutsideInterview(bela, { ...OUTSIDE, pitchId: world.pitchId }, now),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  const SAME = { ...OUTSIDE, companyName: 'tidewater pay', roleTitle: 'SENIOR PRODUCT MANAGER' };

  it('joins the application with the same company and role, and moves it on', async () => {
    const title = (await getTrackerPitch(world.asha, world.pitchId))!.roleTitle;
    const added = await addOutsideInterview(
      world.asha,
      { ...SAME, roleTitle: title.toUpperCase() },
      now,
    );
    expect(added.joined).toMatchObject({ pitchId: world.pitchId });
    expect((await own(added.interviewId)).pitchId).toBe(world.pitchId);
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('interview');
    const other = await addOutsideInterview(world.asha, OUTSIDE, now);
    expect(other.joined).toBeNull();
  });

  it('kept apart until now can be joined: nothing typed is lost, and the stage follows', async () => {
    const { interviewId } = await addOutsideInterview(
      world.asha,
      { ...SAME, roleTitle: 'PM, payments', note: 'Bring the case study.' },
      now,
    );
    expect((await own(interviewId)).pitchId).toBeNull();
    const bela = await addCandidate('bela');
    for (const [who, id, pitch] of [
      [bela, interviewId, world.pitchId],
      [world.asha, interviewId, 999_999],
    ] as const) {
      await expect(joinOutsideInterview(who, id, pitch, now)).rejects.toMatchObject({
        code: 'not_found',
      });
    }
    await joinOutsideInterview(world.asha, interviewId, world.pitchId, now);
    expect(await own(interviewId)).toMatchObject({
      pitchId: world.pitchId,
      roleTitle: 'PM, payments',
      note: 'Bring the case study.',
      startsAt: new Date('2027-01-05T10:30:00Z'),
    });
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('interview');
  });

  it('moves the application on also when it is linked by an edit', async () => {
    const { interviewId } = await addOutsideInterview(world.asha, OUTSIDE, now);
    const linked = { ...OUTSIDE, pitchId: world.pitchId };
    await updateOutsideInterview(world.asha, interviewId, linked, now);
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('interview');
  });

  it('cannot be used to change one arranged on Rolish', async () => {
    const id = await propose();
    await expect(updateOutsideInterview(world.asha, id, OUTSIDE, now)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(removeOutsideInterview(world.asha, id)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

it('gives the notetaker the booked ones only, with a time range', async () => {
  const id = await propose();
  expect(await listBookedInterviews(world.asha)).toEqual([]);
  await book(id);
  expect(await listBookedInterviews(world.asha)).toEqual([
    {
      id,
      source: 'rolish',
      companyName: 'Tidewater Pay (fictional)',
      roleTitle: expect.any(String),
      startsAt: new Date('2026-12-28T05:00:00Z'),
      endsAt: new Date('2026-12-28T05:45:00Z'),
      format: 'video',
      pitchId: world.pitchId,
      applicationId: world.applicationId,
    },
  ]);
  expect(
    await listBookedInterviews(world.asha, { from: new Date('2026-12-29T00:00:00Z') }),
  ).toEqual([]);
  expect(
    await listBookedInterviews(world.asha, { to: new Date('2026-12-29T00:00:00Z') }),
  ).toHaveLength(1);
});

describe('the calendar file', () => {
  it('is given to either side for a booked interview, and not before', async () => {
    const id = await propose();
    const candidate = { kind: 'candidate', userId: world.asha } as const;
    expect(await getCalendarFile(candidate, id)).toBeNull();
    await book(id);
    const theirs = await getCalendarFile(candidate, id);
    expect(theirs).toContain('DTSTART;TZID=Asia/Kolkata:20261228T103000');
    expect(theirs).toContain('LOCATION:https://meet.example.test/abc');
    const team = await getCalendarFile({ kind: 'hiring', actor: world.ravi.actor }, id);
    expect(team).toContain('Asha Sample');
    expectNoCandidatePay(team);
    // A moved interview replaces the old entry: same id, higher sequence.
    const sequence = (file: string | null) => Number(/SEQUENCE:(\d+)/.exec(file ?? '')?.[1]);
    await proposeNewTimes(world.priya.actor, id, { ...PROPOSAL, slots: ['2027-01-04T17:30'] }, now);
    await book(id);
    const moved = await getCalendarFile(candidate, id);
    expect(sequence(moved)).toBeGreaterThan(sequence(theirs));
    await cancelAsHiring(world.priya.actor, id, now);
    expect(await getCalendarFile(candidate, id)).toContain('STATUS:CANCELLED');
  });
});

describe('reminders', () => {
  it('go to both sides a day and an hour before, once each', async () => {
    await book(await propose());
    world.notices.length = 0;
    const start = new Date('2026-12-28T05:00:00Z').getTime();
    const before = (hours: number) => ({ now: new Date(start - hours * 3_600_000) });
    await runInterviewUpkeep(before(25));
    expect(world.notices).toEqual([]);
    await Promise.all([runInterviewUpkeep(before(24)), runInterviewUpkeep(before(24))]);
    expect(world.notices.map((notice) => notice.to).sort()).toEqual([
      'asha@example.test',
      'priya.h@example.test',
    ]);
    expect(world.notices[0]!.body).toMatch(/Mon 28 Dec 2026, 10:30 am/);
    expect(world.notices.map((notice) => notice.body).join()).not.toMatch(/tidewater|asha/i);
    await runInterviewUpkeep(before(1));
    await runInterviewUpkeep(before(0.5));
    expect(world.notices).toHaveLength(4);
  });

  it('skip one booked too late for it, and one that was cancelled', async () => {
    const id = await propose({ slots: ['2026-12-26T18:00'] });
    await book(id);
    world.notices.length = 0;
    // Booked five hours before: the day reminder would only repeat the booking.
    await runInterviewUpkeep({ now: later(1) });
    expect(world.notices).toEqual([]);
    await cancelAsHiring(world.priya.actor, id, { now: later(2) });
    world.notices.length = 0;
    await runInterviewUpkeep({ now: later(5) });
    expect(world.notices).toEqual([]);
  });

  it('go only to the candidate for an interview they added themselves', async () => {
    await addOutsideInterview(
      world.asha,
      {
        companyName: 'Orchard Labs (fictional)',
        roleTitle: 'Group Product Manager',
        startsAt: '2027-01-05T16:00',
        durationMinutes: 60,
        format: 'phone',
        place: '',
        attendees: '',
        note: '',
      },
      now,
    );
    world.notices.length = 0;
    await runInterviewUpkeep({ now: new Date('2027-01-05T09:45:00Z') });
    expect(world.notices.map((notice) => notice.to)).toEqual(['asha@example.test']);
  });
});
