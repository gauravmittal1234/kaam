import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { getApplication, getOwnThread, moveStage } from '@/modules/hiring';
import { acceptSlot, listOwnInterviews, proposeInterview } from '@/modules/interviews';
import { getTrackerPitch } from '@/modules/outreach';
import { resetPorts } from '@/ports/registry';
import { setUpApplicationWorld, putOnHold, type ApplicationWorld } from '@/test/applications';
import { expectNoCandidatePay } from '@/test/hiring';
import { addCandidate } from '@/test/pitch';
import {
  addOutsideOffer,
  answerOffer,
  breakdownOf,
  getOwnOffer,
  joinOutsideOffer,
  listOffersForApplication,
  listOwnOffers,
  makeOffer,
  removeOutsideOffer,
  updateOutsideOffer,
  withdrawOffer,
} from './index';

const NOW = new Date('2026-12-26T07:00:00Z');
const now = { now: NOW };
const TERMS = {
  engagement: 'full_time',
  fixedYearly: 4_800_000,
  variableYearly: 600_000,
  joiningBonus: 200_000,
  esopText: 'About 0.05%, four-year vesting',
  rate: null,
  ratePeriod: null,
  lengthMonths: null,
  startDate: '2027-02-01',
  answerBy: '2027-01-05',
  note: 'We loved the case study.',
};
const CONTRACT = {
  ...TERMS,
  engagement: 'contract',
  fixedYearly: null,
  variableYearly: null,
  joiningBonus: null,
  esopText: '',
  rate: 250_000,
  ratePeriod: 'month',
  lengthMonths: 3,
};
const OUTSIDE = { ...TERMS, companyName: 'Orchard Labs (fictional)', roleTitle: 'Group PM' };
let world: ApplicationWorld;

beforeEach(async () => {
  world = await setUpApplicationWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const make = async (input: object = {}, options: object = {}) =>
  (
    await makeOffer(
      world.priya.actor,
      world.applicationId,
      { ...TERMS, ...input },
      { ...now, ...options },
    )
  ).offerId;

describe('making an offer', () => {
  it('is in the currency it is made in, for both sides', async () => {
    const id = await make(
      { currency: 'AED', fixedYearly: 280_000, variableYearly: null, joiningBonus: 9_000 },
      { choices: { meant: ['currency'] } },
    );
    expect(await getOwnOffer(world.asha, id, now)).toMatchObject({
      currency: 'AED',
      fixedYearly: 280_000,
    });
    await expect(make({ currency: 'dirham' }, { replaces: id })).rejects.toMatchObject({
      code: 'validation',
    });
  });

  it('gives the candidate the terms, and moves both stages to Offer', async () => {
    const id = await make();
    expect(await getOwnOffer(world.asha, id, now)).toMatchObject({
      ...TERMS,
      id,
      source: 'rolish',
      status: 'open',
      companyName: 'Tidewater Pay (fictional)',
      applicationId: world.applicationId,
      pitchId: world.pitchId,
      isPastDue: false,
    });
    expect((await getApplication(world.priya.actor, world.applicationId))?.stage).toBe('offer');
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('offer');
    expect((await getOwnThread(world.asha, world.applicationId))?.canReply).toBe(true);
  });

  it('tells the candidate without a name or a figure', async () => {
    await make();
    const text = `${world.notices[0]!.subject} ${world.notices[0]!.body}`;
    expect(text).toMatch(/offer/i);
    expect(text).not.toMatch(/tidewater|priya|product manager|\d{2},|lakh|48/i);
  });

  it('takes contract and project terms', async () => {
    const isMeant = { choices: { meant: ['kind'] } };
    const id = await make(CONTRACT, isMeant);
    expect(await getOwnOffer(world.asha, id, now)).toMatchObject(CONTRACT);
    const next = await make(
      { ...CONTRACT, engagement: 'project', ratePeriod: 'project', lengthMonths: null },
      { replaces: id, ...isMeant },
    );
    expect(await getOwnOffer(world.asha, next, now)).toMatchObject({ engagement: 'project' });
  });

  it.each([
    [{ fixedYearly: null }, /fixed pay/i],
    [{ fixedYearly: 0 }, /fixed pay/i],
    [{ fixedYearly: 4800000.5 }, /whole number/i],
    [{ variableYearly: -1 }, /whole number/i],
    // 48 typed as rupees once went out as a real offer of ₹48 a year.
    [{ fixedYearly: 48 }, /less than ₹1 lakh a year.*in lakh/i],
    [{ fixedYearly: 480_000_000_000 }, /too much/i],
    [{ fixedYearly: 480_000_000 }, /more than ₹10 crore/i],
    [{ variableYearly: 6 }, /variable pay.*in lakh/i],
    [{ joiningBonus: 2 }, /joining bonus.*in lakh/i],
    [{ ...CONTRACT, rate: 90 }, /less than ₹5,000 a month/i],
    [{ rate: 1000, ratePeriod: 'day' }, /full-time offer/i],
    [{ ...CONTRACT, fixedYearly: 100 }, /rate/i],
    [{ ...CONTRACT, rate: null }, /rate/i],
    [{ ...CONTRACT, lengthMonths: null }, /how many months/i],
    [{ ...CONTRACT, lengthMonths: 61 }, /how many months/i],
    [{ ...CONTRACT, ratePeriod: 'project' }, /per month or per day/i],
    [{ startDate: '2027-02-30' }, /start date/i],
    [{ answerBy: '2026-12-25' }, /answer-by/i],
    // 48 fixed, 100 variable, 50 on joining, from 1 January 2020, once went out as ₹1.98 crore.
    [{ variableYearly: 10_000_000 }, /variable pay.*twice the fixed pay/i],
    [{ joiningBonus: 5_000_000 }, /joining bonus.*whole year/i],
    [{ joiningBonus: 50_000_000 }, /joining bonus/i],
    [{ startDate: '2020-01-01' }, /start date has passed/i],
    [{ startDate: '2072-02-01' }, /more than a year away/i],
    [{ answerBy: '2027-02-02' }, /after the start date/i],
    [{ ...CONTRACT, startDate: '2026-12-25' }, /start date has passed/i],
    [{ note: 'x'.repeat(2001) }, /2000/],
    [{ extra: 1 }, /check the offer/i],
  ])('refuses %j', async (input, message) => {
    await expect(make(input)).rejects.toMatchObject({
      code: 'validation',
      message: expect.stringMatching(message),
    });
  });

  it('keeps one open offer: a change needs to name the one it replaces', async () => {
    const first = await make();
    await expect(make()).rejects.toMatchObject({ code: 'conflict' });
    const second = await make({ fixedYearly: 5_000_000 }, { replaces: first });
    await expect(make({}, { replaces: first })).rejects.toMatchObject({ code: 'conflict' });
    expect((await getOwnOffer(world.asha, first, now))?.status).toBe('replaced');
    expect((await getOwnOffer(world.asha, second, now))?.fixedYearly).toBe(5_000_000);
    const listed = await listOffersForApplication(world.priya.actor, world.applicationId, now);
    expect(listed.map((offer) => offer.status)).toEqual(['open', 'replaced']);
  });

  it('two teammates offering at once leave one open offer', async () => {
    const results = await Promise.allSettled([
      makeOffer(world.priya.actor, world.applicationId, TERMS, now),
      makeOffer(world.ravi.actor, world.applicationId, TERMS, now),
    ]);
    expect(results.filter((each) => each.status === 'fulfilled')).toHaveLength(1);
  });

  it('is refused on a closed application', async () => {
    await moveStage(world.priya.actor, world.applicationId, 'not_moving_forward', now);
    await expect(make()).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('pay outside the posted range', () => {
  const post = (low: number, high: number) =>
    getPool().query(
      `UPDATE roles SET pay_min = $2, pay_max = $3, pay_currency = 'INR', pay_interval = 'year'
       WHERE id = (SELECT role_id FROM applications WHERE id = $1)`,
      [world.applicationId, low, high],
    );

  it('is refused until the team says it is meant, and nothing is stored or sent', async () => {
    await post(2_500_000, 3_500_000);
    await expect(make()).rejects.toMatchObject({
      code: 'validation',
      message:
        'The fixed pay, ₹48 lakh, is more than the ₹25 to 35 lakh a year on the role. Confirm that you mean it.',
    });
    await expect(make({ fixedYearly: 2_000_000 })).rejects.toMatchObject({ code: 'validation' });
    expect(await listOwnOffers(world.asha, now)).toEqual([]);
    expect(world.notices).toEqual([]);
    const id = await make({}, { choices: { meant: ['posted'] } });
    expect((await getOwnOffer(world.asha, id, now))?.fixedYearly).toBe(4_800_000);
  });

  it('asks nothing inside the range', async () => {
    await post(4_500_000, 6_000_000);
    expect(await make()).toBeGreaterThan(0);
  });

  it('asks about each thing that looks like a slip, also when an offer is changed', async () => {
    await post(4_500_000, 6_000_000);
    const large = { variableYearly: 3_000_000, joiningBonus: 2_500_000 };
    await expect(make(large)).rejects.toMatchObject({
      message: expect.stringMatching(/variable pay, ₹30 lakh, is more than half/),
    });
    await expect(make(large, { choices: { meant: ['variable'] } })).rejects.toMatchObject({
      message: expect.stringMatching(/joining bonus, ₹25 lakh, is more than half/),
    });
    await expect(
      make(large, { choices: { meant: ['variable', 'joining'] } }),
    ).rejects.toMatchObject({ message: expect.stringMatching(/comes to ₹1\.03 crore/) });
    const id = await make(large, { choices: { meant: ['variable', 'joining', 'total'] } });

    await expect(make({}, { replaces: id })).rejects.toMatchObject({
      message: expect.stringMatching(/less than the offer they have now/),
    });
    await expect(
      make({ ...large, startDate: '2026-12-01' }, { replaces: id }),
    ).rejects.toMatchObject({ message: expect.stringMatching(/start date has passed/) });
    await expect(make(large, { replaces: id })).rejects.toMatchObject({
      message: expect.stringMatching(/terms they already have/),
    });
    expect((await getOwnOffer(world.asha, id, now))?.status).toBe('open');
    expect(await make({}, { replaces: id, choices: { meant: ['lower'] } })).toBeGreaterThan(id);
  });
});

describe('an offer while an interview is still open', () => {
  const propose = () =>
    proposeInterview(
      world.priya.actor,
      world.applicationId,
      {
        format: 'video',
        durationMinutes: 45,
        slots: ['2026-12-28T11:00'],
        place: 'https://meet.example.test/abc',
        attendees: '',
        note: '',
      },
      now,
    );
  const interview = async () => (await listOwnInterviews(world.asha, now))[0]!;

  it('is refused until the team says what becomes of it', async () => {
    await propose();
    await expect(make()).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/keep or cancel/),
    });
    await make({}, { choices: { interviews: 'keep' } });
    expect((await interview()).status).toBe('proposed');
    expect(world.notices.at(-1)!.body).not.toMatch(/interview/i);
  });

  it('cancels the open times and says so to the candidate', async () => {
    await propose();
    await make({}, { choices: { interviews: 'cancel' } });
    expect(await interview()).toMatchObject({ status: 'cancelled', cancelledBy: 'hiring' });
    expect(world.notices.at(-1)!.body).toMatch(/interview times they offered no longer stand/);
  });

  it('says a booked one will not go ahead', async () => {
    await propose();
    const { id, slots } = await interview();
    await acceptSlot(world.asha, id, slots[0]!.id, now);
    await make({}, { choices: { interviews: 'cancel' } });
    expect((await interview()).status).toBe('cancelled');
    expect(world.notices.at(-1)!.body).toMatch(/interview planned with them will not go ahead/);
  });
});

describe('answering', () => {
  it('accepts exactly the terms on screen, once, and does not mark anyone hired', async () => {
    const id = await make();
    world.notices.length = 0;
    await answerOffer(world.asha, id, 'accepted', now);
    await answerOffer(world.asha, id, 'accepted', now);
    expect((await getOwnOffer(world.asha, id, now))?.status).toBe('accepted');
    expect((await getApplication(world.priya.actor, world.applicationId))?.stage).toBe('offer');
    expect(world.notices).toHaveLength(1);
    expect(world.notices[0]!.to).toBe('priya.h@example.test');
    expect(world.notices[0]!.body).not.toMatch(/asha/i);
    await expect(answerOffer(world.asha, id, 'declined', now)).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(make({}, { replaces: id })).rejects.toMatchObject({ code: 'conflict' });
    await expect(withdrawOffer(world.priya.actor, id, now)).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('refuses terms that were just replaced or withdrawn', async () => {
    const first = await make();
    const second = await make({ fixedYearly: 5_000_000 }, { replaces: first });
    await expect(answerOffer(world.asha, first, 'accepted', now)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/newer/),
    });
    await withdrawOffer(world.priya.actor, second, now);
    await expect(answerOffer(world.asha, second, 'accepted', now)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/withdr/),
    });
  });

  it('accepting while the terms change ends one way or the other, never both', async () => {
    const first = await make();
    const [accepted, changed] = await Promise.allSettled([
      answerOffer(world.asha, first, 'accepted', now),
      makeOffer(
        world.priya.actor,
        world.applicationId,
        { ...TERMS, fixedYearly: 4_000_000 },
        { ...now, replaces: first },
      ),
    ]);
    expect([accepted.status, changed.status].sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('can be accepted until the end of the answer-by day in India, and declined after', async () => {
    const id = await make();
    const late = { now: new Date('2027-01-05T18:30:00Z') };
    expect((await getOwnOffer(world.asha, id, late))?.isPastDue).toBe(true);
    await expect(answerOffer(world.asha, id, 'accepted', late)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/ask/i),
    });
    await answerOffer(world.asha, id, 'declined', late);
    const other = await make({ answerBy: null });
    await answerOffer(world.asha, other, 'accepted', { now: new Date('2027-01-05T18:29:00Z') });
  });

  it('cannot be accepted once the application is closed', async () => {
    const id = await make();
    await moveStage(world.priya.actor, world.applicationId, 'not_moving_forward', now);
    await expect(answerOffer(world.asha, id, 'accepted', now)).rejects.toMatchObject({
      code: 'conflict',
    });
  });
});

describe('while the company is not reviewed', () => {
  it('an offer cannot be accepted, says so, and can be declined', async () => {
    const id = await make();
    expect((await getOwnOffer(world.asha, id, now))?.isOnHold).toBe(false);
    await putOnHold(world.priya);
    expect((await getOwnOffer(world.asha, id, now))?.isOnHold).toBe(true);
    await expect(answerOffer(world.asha, id, 'accepted', now)).rejects.toMatchObject({
      code: 'conflict',
      message: expect.stringMatching(/on hold/),
    });
    await answerOffer(world.asha, id, 'declined', now);
    expect((await getOwnOffer(world.asha, id, now))?.status).toBe('declined');
  });
});

describe('an answer nobody at the company can be told about', () => {
  it('is kept, logged, and the candidate is told', async () => {
    const id = await make();
    await getPool().query('UPDATE users SET is_work_email_verified = false WHERE company_id = $1', [
      world.priya.companyId,
    ]);
    world.notices.length = 0;
    const logger = getLogger();
    const warn = vi.spyOn(logger, 'warn');
    await answerOffer(world.asha, id, 'accepted', now);
    const logged = warn.mock.calls.map(([event]) => event);
    warn.mockRestore();
    expect(world.notices).toEqual([]);
    expect(logged).toContain('hiring.team_not_reachable');
    expect(await getOwnOffer(world.asha, id, now)).toMatchObject({
      status: 'accepted',
      isTeamTold: false,
    });
  });

  it('is not said of one that was passed on', async () => {
    const id = await make();
    await answerOffer(world.asha, id, 'accepted', now);
    expect((await getOwnOffer(world.asha, id, now))?.isTeamTold).toBe(true);
  });
});

describe('who can reach an offer', () => {
  it('is only the company and the candidate', async () => {
    const id = await make();
    const other = await addCandidate('other');
    expect(await getOwnOffer(other, id, now)).toBeNull();
    expect(await listOwnOffers(other, now)).toEqual([]);
    expect(await listOffersForApplication(world.zed.actor, world.applicationId, now)).toEqual([]);
    for (const attempt of [
      () => answerOffer(other, id, 'accepted', now),
      () => withdrawOffer(world.zed.actor, id, now),
      () => makeOffer(world.zed.actor, world.applicationId, TERMS, now),
      () => updateOutsideOffer(world.asha, id, OUTSIDE, now),
      () => removeOutsideOffer(world.asha, id),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'not_found' });
    }
  });

  it('is refused to a team whose company is no longer reviewed, or whose work email lapsed', async () => {
    const id = await make();
    await getPool().query('UPDATE users SET is_work_email_verified = false WHERE id = $1', [
      world.ravi.actor.userId,
    ]);
    await expect(withdrawOffer(world.ravi.actor, id, now)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await getPool().query(
      'UPDATE companies SET created_by_user_id = $2, reviewed_at = NULL WHERE id = $1',
      [world.priya.companyId, world.priya.user.id],
    );
    await expect(withdrawOffer(world.priya.actor, id, now)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('shows the hiring side none of the candidate’s own pay', async () => {
    await make();
    expectNoCandidatePay(
      await listOffersForApplication(world.priya.actor, world.applicationId, now),
    );
  });

  it('has no code that could read the candidate’s own pay, here or in interviews', () => {
    const banned =
      /getOwnPay|private-pay|private_pay|minimumPay|currentPay|minimum_pay|current_pay|getPreferences|compareWithOwnMinimum|@\/modules\/(profile|pay|matching|negotiation)/;
    for (const name of ['offers', 'interviews']) {
      const root = path.resolve(process.cwd(), 'src/modules', name);
      const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
        (file) => /\.tsx?$/.test(file) && !/\.test\./.test(file),
      );
      expect(files.length).toBeGreaterThan(5);
      for (const file of files) {
        expect(readFileSync(path.join(root, file), 'utf8'), file).not.toMatch(banned);
      }
    }
  });
});

describe('an offer from elsewhere', () => {
  it('is kept, changed and removed by the candidate, and no company sees it', async () => {
    const { offerId } = await addOutsideOffer(world.asha, OUTSIDE, now);
    expect(await getOwnOffer(world.asha, offerId, now)).toMatchObject({
      source: 'outside',
      companyName: 'Orchard Labs (fictional)',
      fixedYearly: 4_800_000,
      applicationId: null,
    });
    await updateOutsideOffer(world.asha, offerId, { ...OUTSIDE, fixedYearly: 5_100_000 }, now);
    expect((await getOwnOffer(world.asha, offerId, now))?.fixedYearly).toBe(5_100_000);
    expect(await listOffersForApplication(world.priya.actor, world.applicationId, now)).toEqual([]);
    const other = await addCandidate('other');
    await expect(updateOutsideOffer(other, offerId, OUTSIDE, now)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(removeOutsideOffer(other, offerId)).rejects.toMatchObject({ code: 'not_found' });
    await removeOutsideOffer(world.asha, offerId);
    expect(await getOwnOffer(world.asha, offerId, now)).toBeNull();
  });

  it('can belong to one of their pitches, and moves its stage', async () => {
    const { offerId } = await addOutsideOffer(
      world.asha,
      { ...OUTSIDE, companyName: '', roleTitle: '', pitchId: world.pitchId },
      now,
    );
    expect(await getOwnOffer(world.asha, offerId, now)).toMatchObject({
      companyName: 'Tidewater Pay (fictional)',
      pitchId: world.pitchId,
    });
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('offer');
    const other = await addCandidate('other');
    await expect(
      addOutsideOffer(other, { ...OUTSIDE, pitchId: world.pitchId }, now),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('joins the application with the same company and role instead of standing beside it', async () => {
    const title = (await getTrackerPitch(world.asha, world.pitchId))!.roleTitle;
    const { offerId, joined } = await addOutsideOffer(
      world.asha,
      { ...OUTSIDE, companyName: 'Tidewater Pay', roleTitle: title.toLowerCase() },
      now,
    );
    expect(joined?.pitchId).toBe(world.pitchId);
    expect((await getOwnOffer(world.asha, offerId, now))?.pitchId).toBe(world.pitchId);
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('offer');
  });

  it('kept apart until now can be joined, with what was typed kept, and only by its owner', async () => {
    const { offerId, joined } = await addOutsideOffer(world.asha, OUTSIDE, now);
    expect(joined).toBeNull();
    const other = await addCandidate('other');
    await expect(joinOutsideOffer(other, offerId, world.pitchId, now)).rejects.toMatchObject({
      code: 'not_found',
    });
    await joinOutsideOffer(world.asha, offerId, world.pitchId, now);
    expect(await getOwnOffer(world.asha, offerId, now)).toMatchObject({
      pitchId: world.pitchId,
      roleTitle: 'Group PM',
      fixedYearly: 4_800_000,
    });
    expect((await getTrackerPitch(world.asha, world.pitchId))?.stage).toBe('offer');
  });

  it('can be in another currency, never converted and never compared in rupees', async () => {
    const abroad = { ...OUTSIDE, currency: 'USD', fixedYearly: 150_000, joiningBonus: 10_000 };
    const { offerId } = await addOutsideOffer(world.asha, { ...abroad, variableYearly: null }, now);
    const offer = (await getOwnOffer(world.asha, offerId, now))!;
    expect(offer).toMatchObject({ currency: 'USD', fixedYearly: 150_000 });
    expect(breakdownOf(offer).lines.map(({ text }) => text)).toEqual(
      expect.arrayContaining(['US$150,000 a year', 'US$10,000']),
    );
    await expect(
      addOutsideOffer(world.asha, { ...abroad, currency: 'gold' }, now),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it.each(['part_time', 'internship'])('can be %s, paid by the month', async (engagement) => {
    const terms = { ...OUTSIDE, ...CONTRACT, engagement, rate: 40_000, lengthMonths: null };
    const { offerId } = await addOutsideOffer(world.asha, terms, now);
    expect(await getOwnOffer(world.asha, offerId, now)).toMatchObject({ engagement, rate: 40_000 });
    await expect(
      addOutsideOffer(world.asha, { ...terms, ratePeriod: 'project' }, now),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('a hiring team offers in any currency we know, and the three kinds of work it had', async () => {
    for (const odd of [{ currency: 'XXX' }, { ...CONTRACT, engagement: 'internship' }]) {
      await expect(
        makeOffer(world.priya.actor, world.applicationId, { ...TERMS, ...odd }, now),
      ).rejects.toMatchObject({ code: 'validation' });
    }
    const abroad = { ...TERMS, currency: 'AED' };
    await makeOffer(world.priya.actor, world.applicationId, abroad, now);
    expect((await getPool().query('SELECT currency FROM offers')).rows).toEqual([
      { currency: 'AED' },
    ]);
  });

  it('needs a company and a role', async () => {
    await expect(
      addOutsideOffer(world.asha, { ...OUTSIDE, roleTitle: ' ' }, now),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('is not answered on Rolish', async () => {
    const { offerId } = await addOutsideOffer(world.asha, OUTSIDE, now);
    await expect(answerOffer(world.asha, offerId, 'accepted', now)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
