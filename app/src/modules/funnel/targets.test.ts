import { describe, expect, it } from 'vitest';
import { PUBLISHED, ROLE_TYPES } from './rates';
import {
  currentStep,
  headline,
  homeHeadline,
  paceLabels,
  paceOf,
  projected,
  targetFor,
  toNextInterview,
  weekHeadline,
  type Counts,
} from './targets';
import { calendarWeeks, countWeeks, mondayOf, streakOf } from './weeks';

const at = (applied: number, replied = 0, interview = 0, offer = 0): Counts => ({
  applied,
  replied,
  interview,
  offer,
});

describe('targets', () => {
  it('are worked out from the published rates', () => {
    expect(targetFor('engineering', at(0))).toMatchObject({
      applied: 380,
      interview: 14,
      perInterview: 28,
      isOwnRate: false,
      basis: 'Usual for engineering roles, worldwide',
    });
    expect(targetFor('sales', at(0))).toMatchObject({
      applied: 205,
      interview: 10,
      perInterview: 21,
    });
    for (const type of ROLE_TYPES) expect(targetFor(type, at(0)).applied).toBeGreaterThan(200);
  });

  it('use their own rate only from 20 applications and 3 interviews', () => {
    expect(targetFor('product', at(19, 3, 3)).isOwnRate).toBe(false);
    expect(targetFor('product', at(20, 3, 2)).isOwnRate).toBe(false);
    const own = targetFor('product', at(20, 3, 3));
    expect(own).toMatchObject({ isOwnRate: true, basis: 'At your own rate', perInterview: 7 });
    expect(own.applied).toBe(Math.round(1 / (0.15 * PUBLISHED.technical.toOffer) / 5) * 5);
    expect(own.interview).toBe(14);
  });

  it('stay finite when every application reached an interview', () => {
    const own = targetFor('data', at(20, 20, 20));
    expect(own.perInterview).toBe(1);
    expect(toNextInterview(20, own)).toBe(1);
  });
});

describe('the headline', () => {
  const line = (counts: Counts) => headline(counts, targetFor('engineering', counts));
  it('names the next near mark, never zero and never the far one', () => {
    expect(line(at(0))).toMatch(/Send your first/);
    expect(line(at(12))).toBe('16 more applications to your next likely interview');
    expect(line(at(27))).toBe('1 more application to your next likely interview');
    expect(line(at(28))).toBe('28 more applications to your next likely interview');
    expect(line(at(400, 30, 12))).toBe('2 more interviews to your next likely offer');
    expect(line(at(60, 6, 4, 1))).toMatch(/^You reached an offer\./);
  });
});

describe('the pace', () => {
  const target = targetFor('engineering', at(0));
  it('speaks in averages', () => {
    expect(paceOf(10, at(0), target)).toEqual({
      interviews: 'About 2 interviews a month',
      offer: 'an offer in about 9 months',
    });
    expect(paceOf(1, at(0), target)).toEqual({
      interviews: 'About 1 interview every 6 months',
      offer: 'an offer in more than 2 years',
    });
    expect(paceOf(40, at(380, 40, 13), target).offer).toBe('an offer in about a month');
    expect(paceOf(40, at(380, 40, 13, 1), target).offer).toMatch(/^another offer/);
  });
  it('projects from where they are', () => {
    const after = projected(12, at(24, 3, 1), target, 3);
    expect(after.applied).toBeCloseTo(180);
    expect(after.interview).toBeCloseTo(1 + 156 * 0.036);
  });
  it('knows the step they are on', () => {
    expect(currentStep(at(0))).toBe('applied');
    expect(currentStep(at(9, 0, 1))).toBe('interview');
  });
});

describe('weeks', () => {
  it('start on Monday at midnight in India', () => {
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(mondayOf('2026-12-28')).toBe('2026-12-28');
    // 18:29 and 18:30 UTC on Sunday are 11:59 pm Sunday and midnight Monday in India.
    const last = (now: string) => countWeeks([], new Date(now), 8).at(-1)?.monday;
    expect(last('2026-12-27T18:29:59Z')).toBe('2026-12-21');
    expect(last('2026-12-27T18:30:00Z')).toBe('2026-12-28');
  });
  it('count each day once and leave out what is older', () => {
    const days = ['2026-12-28', '2027-01-03', '2027-01-04', '2026-01-01'];
    const weeks = countWeeks(days, new Date('2027-01-05T06:00:00Z'), 2);
    expect(weeks).toEqual([
      { monday: '2026-12-28', count: 2 },
      { monday: '2027-01-04', count: 1 },
    ]);
  });
});

describe('homeHeadline', () => {
  const target = targetFor('product', at(1));
  it('says a long way as what is left of this week', () => {
    expect(homeHeadline(at(1), target, 1, 10)).toBe(
      '9 more applications to reach your goal this week',
    );
    expect(homeHeadline(at(1), target, 9, 10)).toBe(
      '1 more application to reach your goal this week',
    );
    expect(homeHeadline(at(12), target, 12, 10)).toContain('You reached your goal');
  });
  it('says the way itself when it is short, or nothing has gone yet', () => {
    expect(homeHeadline(at(0), target, 0, 10)).toBe(headline(at(0), target));
    expect(homeHeadline(at(27), target, 1, 10)).toBe(headline(at(27), target));
    expect(homeHeadline(at(60, 5, 3, 1), target, 1, 10)).toBe(headline(at(60, 5, 3, 1), target));
  });
});

describe('the plan', () => {
  const target = targetFor('product', at(1));
  it('names the pace on each handle', () => {
    expect(paceLabels(10, at(1), target)).toEqual({
      applied: '10 a week',
      interview: '2 a month',
      offer: 'in 9 mo',
    });
    expect(paceLabels(1, at(1), target)).toEqual({
      applied: '1 a week',
      interview: '1 in 6 mo',
      offer: 'in 2+ years',
    });
  });
  it('says what this week still asks for', () => {
    expect(weekHeadline(0, 10)).toBe('Nothing sent yet, 10 to go');
    expect(weekHeadline(4, 10)).toBe('4 sent, 6 to go');
    expect(weekHeadline(12, 10)).toBe('12 sent, goal reached');
  });

  const now = new Date('2027-01-05T06:00:00Z');
  it('draws the weeks back to the first with something sent, this one on top', () => {
    const weeks = calendarWeeks(['2026-12-28', '2026-12-28', '2027-01-04'], now, 8);
    expect(weeks.map((week) => [week.monday, week.count])).toEqual([
      ['2027-01-04', 1],
      ['2026-12-28', 2],
    ]);
    expect(weeks[1]?.days[0]).toEqual({ day: '2026-12-28', count: 2 });
    expect(weeks[1]?.days).toHaveLength(7);
    expect(calendarWeeks([], now, 8).map((week) => week.monday)).toEqual(['2027-01-04']);
  });
  it('counts weeks in a row, and a week that has only begun breaks nothing', () => {
    expect(streakOf([], now)).toBe(0);
    expect(streakOf(['2027-01-04', '2026-12-30', '2026-12-21'], now)).toBe(3);
    expect(streakOf(['2026-12-30', '2026-12-21'], now)).toBe(2);
    expect(streakOf(['2026-12-21'], now)).toBe(0);
  });
});
