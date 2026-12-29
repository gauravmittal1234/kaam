import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import {
  acceptSlot,
  cancelAsHiring,
  listOwnInterviews,
  proposeInterview,
  proposeNewTimes,
  updateDetails,
} from '@/modules/interviews';
import { getOwnOffer, listOwnOffers, makeOffer, withdrawOffer } from '@/modules/offers';
import { withOwnApplication } from '@/modules/hiring';
import { resetPorts } from '@/ports/registry';
import { setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { askToNotify, CANDIDATE_NOTICES_PER_DAY } from './index';

const NOW = new Date('2026-12-26T07:00:00Z');
const now = { now: NOW };
const later = (hours: number) => ({ now: new Date(NOW.getTime() + hours * 3_600_000) });
const PROPOSAL = {
  slots: ['2026-12-28T10:30', '2026-12-29T15:00'],
  durationMinutes: 45,
  format: 'video',
  place: 'https://meet.example.test/abc',
  attendees: 'Priya Example',
  note: '',
};
const TERMS = {
  engagement: 'full_time',
  fixedYearly: 4_800_000,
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

beforeEach(async () => {
  world = await setUpApplicationWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const propose = async (at = now) =>
  (await proposeInterview(world.priya.actor, world.applicationId, PROPOSAL, at)).interviewId;
const own = async (id: number) =>
  (await listOwnInterviews(world.asha, now)).find((each) => each.id === id)!;
const book = async (id: number) => acceptSlot(world.asha, id, (await own(id)).slots[0]!.id, now);
const toCandidate = () => world.notices.filter((notice) => notice.to === 'asha@example.test');
const changeNote = (id: number, note: string) =>
  updateDetails(
    world.priya.actor,
    id,
    { place: PROPOSAL.place, attendees: PROPOSAL.attendees, note },
    now,
  );
/** Use up the day's emails with times offered and taken back. */
const useUp = async () => {
  while (toCandidate().length < CANDIDATE_NOTICES_PER_DAY) {
    await cancelAsHiring(world.priya.actor, await propose(), now);
  }
  world.notices.length = 0;
};

describe('emails about the interviews and offers of one application', () => {
  it('stop after the daily limit however often a team proposes and cancels, and the last one says so', async () => {
    let last = 0;
    for (let round = 0; round < 10; round += 1) {
      last = await propose();
      await cancelAsHiring(world.priya.actor, last, now);
    }
    expect(toCandidate()).toHaveLength(CANDIDATE_NOTICES_PER_DAY);
    const said = toCandidate().map((notice) => /no more emails today/.test(notice.body));
    expect(said).toEqual([false, false, false, false, true]);
    // What was not emailed is on the candidate's own screens.
    expect(await listOwnInterviews(world.asha, now)).toHaveLength(10);
    expect((await own(last)).status).toBe('cancelled');
  });

  it('count new times, details, offers and withdrawals together', async () => {
    const id = await propose();
    await proposeNewTimes(world.priya.actor, id, PROPOSAL, now);
    await changeNote(id, 'Bring a laptop.');
    const { offerId } = await makeOffer(world.priya.actor, world.applicationId, TERMS, {
      ...now,
      choices: { interviews: 'keep' },
    });
    await withdrawOffer(world.priya.actor, offerId, now);
    expect(toCandidate()).toHaveLength(5);

    const again = await makeOffer(world.priya.actor, world.applicationId, TERMS, {
      ...now,
      choices: { interviews: 'keep' },
    });
    await changeNote(id, 'No laptop.');
    expect(toCandidate()).toHaveLength(5);
    expect((await getOwnOffer(world.asha, again.offerId, now))?.status).toBe('open');
    expect(await listOwnOffers(world.asha, now)).toHaveLength(2);
    expect((await own(id)).note).toBe('No laptop.');
  });

  it.each([
    ['cancelled', (id: number) => cancelAsHiring(world.priya.actor, id, now), /cancelled/],
    [
      'moved',
      (id: number) => proposeNewTimes(world.priya.actor, id, PROPOSAL, now),
      /no longer stands/,
    ],
  ])('still go when a booked interview is %s', async (_how, act, words) => {
    await useUp();
    const id = await propose();
    await book(id);
    expect(toCandidate()).toEqual([]);
    await act(id);
    expect(toCandidate()).toHaveLength(1);
    expect(toCandidate()[0]!.body).toMatch(words);
  });

  it('start again a day later', async () => {
    await useUp();
    await cancelAsHiring(world.priya.actor, await propose(), later(23));
    expect(toCandidate()).toEqual([]);
    await propose(later(25));
    expect(toCandidate()).toHaveLength(1);
    // Nothing older than a day is kept.
    const { rows } = await getPool().query('SELECT id FROM application_notices');
    expect(rows).toHaveLength(1);
  });

  it('hold the limit when many are asked for at the same moment', async () => {
    const leaves = await Promise.all(
      Array.from({ length: 12 }, () =>
        withOwnApplication(world.asha, world.applicationId, (tx) =>
          askToNotify(tx, world.applicationId, now),
        ),
      ),
    );
    expect(leaves.filter((leave) => leave !== 'none')).toHaveLength(CANDIDATE_NOTICES_PER_DAY);
    expect(leaves.filter((leave) => leave === 'last')).toHaveLength(1);
  });
});
