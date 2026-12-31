import { describe, expect, it } from 'vitest';
import { doubtsOf, postedForAYear, postedTerms, type PostedTerms } from './doubts';
import type { OfferTerms } from './types';

const YEAR: OfferTerms = {
  engagement: 'full_time',
  currency: 'INR',
  fixedYearly: 4_800_000,
  variableYearly: 600_000,
  joiningBonus: 200_000,
  esopText: '',
  rate: null,
  ratePeriod: null,
  lengthMonths: null,
};
const MONTH: OfferTerms = {
  ...YEAR,
  engagement: 'contract',
  fixedYearly: null,
  variableYearly: null,
  joiningBonus: null,
  rate: 250_000,
  ratePeriod: 'month',
  lengthMonths: 3,
};
const NOTHING: PostedTerms = { engagement: null, currency: 'INR', pay: null };
const pay = (
  low: number,
  high: number,
  interval: 'year' | 'month' | 'day' | 'project' = 'year',
) => ({ engagement: null, currency: 'INR', pay: { low, high, interval } });
const keys = (...args: Parameters<typeof doubtsOf>) => doubtsOf(...args).map(({ key }) => key);

describe('what is asked about once more before an offer goes', () => {
  it('asks nothing about an ordinary offer', () => {
    expect(keys(YEAR, { posted: pay(4_500_000, 6_000_000) })).toEqual([]);
    expect(keys(YEAR, { posted: NOTHING })).toEqual([]);
    expect(keys(MONTH, { posted: pay(200_000, 300_000, 'month') })).toEqual([]);
  });

  it('asks about parts that are more than half of the fixed pay, not about half', () => {
    const posted = NOTHING;
    expect(keys({ ...YEAR, variableYearly: 2_400_000 }, { posted })).toEqual([]);
    expect(keys({ ...YEAR, variableYearly: 2_400_001 }, { posted })).toEqual(['variable']);
    expect(keys({ ...YEAR, joiningBonus: 3_000_000 }, { posted })).toEqual(['joining']);
  });

  it('asks about the whole only when the fixed pay was not over already', () => {
    expect(keys(YEAR, { posted: pay(4_000_000, 5_000_000) })).toEqual(['total']);
    expect(keys(YEAR, { posted: pay(3_000_000, 4_000_000) })).toEqual(['posted']);
  });

  it('compares a rate with the same period only', () => {
    expect(keys(MONTH, { posted: pay(100_000, 200_000, 'month') })).toEqual(['posted']);
    expect(keys(MONTH, { posted: pay(4_000, 6_000, 'day') })).toEqual([]);
    const day = { ...MONTH, rate: 90_000, ratePeriod: 'day' as const };
    expect(doubtsOf(day, { posted: NOTHING })[0]).toMatchObject({
      key: 'unusual',
      text: '₹90,000 a day is unusually high.',
      meant: 'Yes, I mean ₹90,000 a day',
    });
    expect(keys({ ...day, rate: 300 }, { posted: NOTHING })).toEqual(['unusual']);
  });

  it('asks when the kind of work is not the one posted', () => {
    const posted = { engagement: 'full_time' as const, currency: 'INR', pay: null };
    expect(doubtsOf(MONTH, { posted })[0]).toMatchObject({
      text: 'The role was posted as full time. This offer is a contract.',
      meant: 'Yes, I mean to offer a contract',
    });
  });

  it('asks before an offer gets worse', () => {
    expect(keys({ ...YEAR, fixedYearly: 4_500_000 }, { posted: NOTHING, current: YEAR })).toEqual([
      'lower',
    ]);
    // More on paper, less that is fixed.
    const shifted = { ...YEAR, fixedYearly: 4_500_000, variableYearly: 1_500_000 };
    expect(doubtsOf(shifted, { posted: NOTHING, current: YEAR })[0]?.text).toContain(
      '₹45 lakh fixed',
    );
    expect(keys({ ...MONTH, rate: 200_000 }, { posted: NOTHING, current: MONTH })).toEqual([
      'lower',
    ]);
    expect(keys(MONTH, { posted: NOTHING, current: YEAR })).toEqual([]);
  });

  it('reads a month posted for full-time work as a year, and nothing in another currency', () => {
    expect(postedForAYear(pay(50_000, 70_000, 'month'))).toEqual({ low: 600_000, high: 840_000 });
    const foreign = { min: 90_000, max: 120_000, currency: 'USD', interval: 'year' };
    expect(postedTerms({ engagement: null, pay: foreign })).toEqual({
      engagement: null,
      currency: 'USD',
      pay: { low: 90_000, high: 120_000, interval: 'year' },
    });
  });

  it('never compares two currencies, and asks when they differ', () => {
    const posted = postedTerms({
      engagement: 'full_time',
      pay: { min: 240_000, max: 300_000, currency: 'AED', interval: 'year' },
    });
    const small = { variableYearly: null, joiningBonus: null };
    const dirhams = { ...YEAR, ...small, currency: 'AED' };
    expect(keys({ ...dirhams, fixedYearly: 280_000 }, { posted })).toEqual([]);
    expect(keys({ ...dirhams, fixedYearly: 400_000 }, { posted })).toEqual(['posted']);
    expect(keys({ ...YEAR, ...small }, { posted })).toEqual(['currency']);
    expect(keys({ ...dirhams, fixedYearly: 200_000 }, { posted: NOTHING, current: YEAR })).toEqual(
      [],
    );
  });

  it('starts in the currency of the place where no pay is posted', () => {
    expect(postedTerms({ engagement: null, pay: null, places: ['Dubai'] }).currency).toBe('AED');
    expect(postedTerms({ engagement: null, pay: null, places: ['Hosur'] }).currency).toBe('INR');
  });
});
