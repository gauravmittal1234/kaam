import { describe, expect, it } from 'vitest';
import { breakdownOf, type OfferTerms, offerMonthly } from './types';

const FULL_TIME: OfferTerms = {
  engagement: 'full_time',
  currency: 'INR',
  fixedYearly: 4_800_000,
  variableYearly: 600_000,
  joiningBonus: 200_000,
  esopText: 'About 0.05%, four-year vesting',
  rate: null,
  ratePeriod: null,
  lengthMonths: null,
};
const CONTRACT: OfferTerms = {
  ...FULL_TIME,
  engagement: 'contract',
  fixedYearly: null,
  variableYearly: null,
  joiningBonus: null,
  esopText: '',
  rate: 250_000,
  ratePeriod: 'month',
  lengthMonths: 3,
};

describe('what an offer adds up to', () => {
  it('separates what is fixed from what is not', () => {
    const { lines } = breakdownOf(FULL_TIME);
    expect(
      lines.map(({ key, certainty, yearly, monthly }) => [key, certainty, yearly, monthly]),
    ).toEqual([
      ['fixed', 'fixed', 4_800_000, 400_000],
      ['variable', 'not_guaranteed', 600_000, null],
      ['joining', 'once', 200_000, null],
      ['esop', 'not_cash', null, null],
    ]);
  });

  it('writes a month in full rupees, and in the currency of the offer elsewhere', () => {
    expect(offerMonthly({ currency: 'INR' }, 400_000)).toBe('₹4,00,000');
    expect(offerMonthly({ currency: 'USD' }, 12_500)).toBe('US$12,500');
  });

  it('adds up the first year only as what it is if variable pays in full', () => {
    expect(breakdownOf(FULL_TIME).total).toEqual({
      label: 'First-year pay on paper, if variable pays in full',
      amount: 5_600_000,
    });
    expect(breakdownOf({ ...FULL_TIME, variableYearly: null }).total).toEqual({
      label: 'First-year pay on paper',
      amount: 5_000_000,
    });
  });

  it('never puts a figure on ESOP', () => {
    const esop = breakdownOf(FULL_TIME).lines.find((line) => line.key === 'esop')!;
    expect(esop.text).toBe('About 0.05%, four-year vesting');
    expect(JSON.stringify(esop)).not.toMatch(/₹/);
  });

  it('multiplies a monthly rate by the length, and says on what condition', () => {
    expect(breakdownOf(CONTRACT)).toMatchObject({
      lines: [{ key: 'rate', certainty: 'while_working', monthly: 250_000, yearly: null }],
      total: { label: 'If you work all 3 months', amount: 750_000 },
    });
  });

  it('never turns a day rate into a month, a year or a total', () => {
    const day = breakdownOf({ ...CONTRACT, rate: 12_000, ratePeriod: 'day' });
    expect(day.total).toBeNull();
    expect(day.lines[0]).toMatchObject({ yearly: null, monthly: null, text: '₹12,000 a day' });
  });

  it('shows a project fee as the whole fee', () => {
    const project = breakdownOf({
      ...CONTRACT,
      engagement: 'project',
      rate: 300_000,
      ratePeriod: 'project',
      lengthMonths: null,
    });
    expect(project.total).toEqual({ label: 'For the whole project', amount: 300_000 });
  });
});
