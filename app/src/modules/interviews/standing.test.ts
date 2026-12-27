import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { CANDIDATE_NOTICES_PER_DAY } from '@/modules/application-notices';
import { liftCompanyHold } from '@/modules/companies';
import { moveStage } from '@/modules/hiring';
import { resetPorts } from '@/ports/registry';
import { setUpApplicationWorld, putOnHold, type ApplicationWorld } from '@/test/applications';
import {
  acceptSlot,
  askForOtherTimes,
  cancelAsCandidate,
  getCalendarFile,
  listForApplication,
  listOwnInterviews,
  listUpcomingForCompany,
  proposeInterview,
  proposeNewTimes,
  runInterviewUpkeep,
  updateDetails,
} from './index';

/** What an interview may still do once its application is closed or its company is on hold. */

const NOW = new Date('2026-12-26T07:00:00Z');
const now = { now: NOW };
const DAY_BEFORE = { now: new Date('2026-12-27T05:00:00Z') };
const HOUR_BEFORE = { now: new Date('2026-12-28T04:00:00Z') };
const PROPOSAL = {
  slots: ['2026-12-28T10:30', '2026-12-29T15:00'],
  durationMinutes: 45,
  format: 'video',
  place: 'https://meet.example.test/abc',
  attendees: 'Priya Example, Head of Product',
  note: 'Join at https://meet.example.test/abc five minutes early.',
};
let world: ApplicationWorld;

beforeEach(async () => {
  world = await setUpApplicationWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const propose = async () =>
  (await proposeInterview(world.priya.actor, world.applicationId, PROPOSAL, now)).interviewId;
const own = async (id: number) =>
  (await listOwnInterviews(world.asha, now)).find((each) => each.id === id)!;
const book = async (id: number) => {
  await acceptSlot(world.asha, id, (await own(id)).slots[0]!.id, now);
};
const move = (stage: string, at = now) =>
  moveStage(world.priya.actor, world.applicationId, stage, at);
const candidate = () => ({ kind: 'candidate', userId: world.asha }) as const;

describe('closing an application', () => {
  it.each(['not_moving_forward', 'hired'])(
    'as %s ends a booked interview, and tells the candidate once',
    async (stage) => {
      const id = await propose();
      await book(id);
      world.notices.length = 0;
      await move(stage);
      expect(await own(id)).toMatchObject({ status: 'cancelled', cancelledBy: 'hiring' });
      expect(world.notices.map((notice) => notice.to)).toEqual(['asha@example.test']);
      expect(world.notices[0]!.body).toMatch(/interview .*will not go ahead/i);
      expect(world.notices[0]!.body).not.toMatch(/tidewater|priya|product manager|reject/i);
      // Their calendar can drop it, and nobody is reminded.
      expect(await getCalendarFile(candidate(), id)).toContain('STATUS:CANCELLED');
      await runInterviewUpkeep(DAY_BEFORE);
      expect(world.notices).toHaveLength(1);
    },
  );

  it('ends times nobody has answered yet', async () => {
    const id = await propose();
    const slot = (await own(id)).slots[0]!.id;
    world.notices.length = 0;
    await move('not_moving_forward');
    expect(world.notices).toHaveLength(1);
    expect(world.notices[0]!.body).toMatch(/times they offered/i);
    await expect(acceptSlot(world.asha, id, slot, now)).rejects.toMatchObject({ code: 'conflict' });
    await expect(proposeNewTimes(world.priya.actor, id, PROPOSAL, now)).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('tells the candidate that an interview is off even when the day’s stage emails are used up', async () => {
    const id = await propose();
    await book(id);
    for (const stage of ['offer', 'interview', 'offer', 'interview']) await move(stage);
    world.notices.length = 0;
    await move('not_moving_forward');
    expect(world.notices).toHaveLength(1);
  });

  it('and opening it again brings no interview back', async () => {
    const id = await propose();
    await book(id);
    await move('not_moving_forward');
    await move('interview');
    expect((await own(id)).status).toBe('cancelled');
    expect(await propose()).not.toBe(id);
  });

  it('leaves an interview that has taken place as it was', async () => {
    const id = await propose();
    await book(id);
    await move('not_moving_forward', { now: new Date('2026-12-28T06:00:00Z') });
    expect((await own(id)).status).toBe('booked');
  });

  it('while the candidate accepts ends with nothing booked', async () => {
    const id = await propose();
    const slot = (await own(id)).slots[0]!.id;
    await Promise.allSettled([acceptSlot(world.asha, id, slot, now), move('not_moving_forward')]);
    expect((await own(id)).status).toBe('cancelled');
  });

  it('holds for one closed before this rule: no answer but cancelling, and no reminder', async () => {
    const id = await propose();
    const slot = (await own(id)).slots[0]!.id;
    const close = () =>
      getPool().query(`UPDATE applications SET stage = 'not_moving_forward' WHERE id = $1`, [
        world.applicationId,
      ]);
    await close();
    for (const attempt of [
      () => acceptSlot(world.asha, id, slot, now),
      () => askForOtherTimes(world.asha, id, 'Later', now),
      () => proposeNewTimes(world.priya.actor, id, PROPOSAL, now),
    ]) {
      await expect(attempt()).rejects.toMatchObject({
        code: 'conflict',
        message: expect.stringMatching(/closed/),
      });
    }
    await getPool().query(`UPDATE applications SET stage = 'interview'`);
    await book(id);
    await close();
    world.notices.length = 0;
    await runInterviewUpkeep(DAY_BEFORE);
    expect(world.notices).toEqual([]);
    await cancelAsCandidate(world.asha, id, now);
  });
});

describe('while the company is on hold', () => {
  it('a time cannot be accepted, and the interview can still be cancelled', async () => {
    const id = await propose();
    const slot = (await own(id)).slots[0]!.id;
    await putOnHold(world.priya);
    for (const attempt of [
      () => acceptSlot(world.asha, id, slot, now),
      () => askForOtherTimes(world.asha, id, 'Later', now),
    ]) {
      await expect(attempt()).rejects.toMatchObject({
        code: 'conflict',
        message: expect.stringMatching(/on hold/),
      });
    }
    await cancelAsCandidate(world.asha, id, now);
    expect((await own(id)).status).toBe('cancelled');
  });

  it('no link, reminder or calendar entry leads to the call, and all of it returns with the company', async () => {
    const id = await propose();
    await book(id);
    world.notices.length = 0;
    await putOnHold(world.priya);
    const held = await own(id);
    expect(held).toMatchObject({ status: 'booked', isOnHold: true });
    expect(JSON.stringify(held)).not.toContain('meet.example.test');
    expect(await getCalendarFile(candidate(), id)).toBeNull();
    expect(await getCalendarFile({ kind: 'hiring', actor: world.priya.actor }, id)).toBeNull();
    expect(await listUpcomingForCompany(world.priya.actor, now)).toEqual([]);
    await runInterviewUpkeep(DAY_BEFORE);
    expect(world.notices).toEqual([]);

    await liftCompanyHold(world.priya.companyId, { by: 'staff:100' });
    expect(await own(id)).toMatchObject({ isOnHold: false, place: PROPOSAL.place });
    await runInterviewUpkeep(HOUR_BEFORE);
    expect(world.notices).toHaveLength(2);
  });
});

describe('changing the details', () => {
  const change = (id: number, note: string) =>
    updateDetails(
      world.priya.actor,
      id,
      { place: PROPOSAL.place, attendees: PROPOSAL.attendees, note },
      now,
    );

  it('to what they already are does nothing', async () => {
    const id = await propose();
    world.notices.length = 0;
    for (let n = 0; n < 5; n += 1) await change(id, PROPOSAL.note);
    expect(world.notices).toEqual([]);
  });

  it('is emailed about within the daily limit, and always shown', async () => {
    const id = await propose();
    for (let n = 1; n <= 6; n += 1) await change(id, `Version ${n}`);
    expect(world.notices).toHaveLength(CANDIDATE_NOTICES_PER_DAY);
    expect((await own(id)).note).toBe('Version 6');
  });
});

describe('a booked time that is given up', () => {
  const sequence = (file: string | null) => Number(/SEQUENCE:(\d+)/.exec(file ?? '')?.[1]);

  it.each([
    ['the candidate asks for others', (id: number) => askForOtherTimes(world.asha, id, 'x', now)],
    [
      'the team offers others',
      (id: number) =>
        proposeNewTimes(world.priya.actor, id, { ...PROPOSAL, slots: ['2027-01-04T17:30'] }, now),
    ],
  ])('can be taken out of a calendar when %s, and after a cancellation', async (_who, giveUp) => {
    const id = await propose();
    await book(id);
    const booked = await getCalendarFile(candidate(), id);
    await giveUp(id);
    const expectCancelled = async () => {
      const file = await getCalendarFile(candidate(), id);
      expect(file).toContain('METHOD:CANCEL');
      expect(file).toContain('DTSTART;TZID=Asia/Kolkata:20261228T103000');
      expect(file).not.toContain('meet.example.test');
      expect(sequence(file)).toBeGreaterThan(sequence(booked));
    };
    await expectCancelled();
    expect((await own(id)).givenUp).toEqual({
      startsAt: new Date('2026-12-28T05:00:00Z'),
      endsAt: new Date('2026-12-28T05:45:00Z'),
    });
    expect(
      (await listForApplication(world.priya.actor, world.applicationId, now))[0]?.givenUp,
    ).not.toBeNull();
    await cancelAsCandidate(world.asha, id, now);
    await expectCancelled();
  });

  it('is forgotten once a new time is booked, which replaces it', async () => {
    const id = await propose();
    await book(id);
    await proposeNewTimes(world.priya.actor, id, { ...PROPOSAL, slots: ['2027-01-04T17:30'] }, now);
    await book(id);
    expect((await own(id)).givenUp).toBeNull();
    const file = await getCalendarFile(candidate(), id);
    expect(file).toContain('METHOD:PUBLISH');
    expect(file).toContain('20270104T173000');
  });
});
