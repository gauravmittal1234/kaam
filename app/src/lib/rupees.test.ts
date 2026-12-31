import { describe, expect, it } from 'vitest';
import {
  formatRupees,
  lakhOf,
  moneyInWords,
  parseLakh,
  parseRupees,
  shortRupees,
  writeMoney,
  type MoneyRange,
} from './rupees';

describe('rupees', () => {
  it.each([
    [3_800_000, '₹38,00,000'],
    [950, '₹950'],
  ])('writes %i in full', (amount, text) => expect(formatRupees(amount)).toBe(text));

  it.each([
    [3_800_000, '₹38 lakh'],
    [3_850_000, '₹38.5 lakh'],
    [12_000_000, '₹1.2 crore'],
    [45_000, '₹45,000'],
    [100_000, '₹1 lakh'],
    // Would need rounding, so it is written in full.
    [3_812_345, '₹38,12,345'],
  ])('writes %i short without changing it', (amount, text) =>
    expect(shortRupees(amount)).toBe(text),
  );

  it.each([
    ['38,00,000', 3_800_000],
    ['₹ 45000', 45_000],
    ['', null],
    ['12.5', Number.NaN],
    ['38 lakh', Number.NaN],
  ])('reads %j', (text, amount) => expect(parseRupees(text)).toBe(amount));

  it.each([
    ['42', 4_200_000],
    ['42.5', 4_250_000],
    ['₹ 42 lakh', 4_200_000],
    ['45.12345', 4_512_345],
    ['42,00,000', 420_000_000_000],
    ['', null],
    ['lakh', Number.NaN],
    ['forty', Number.NaN],
    ['42.', Number.NaN],
    ['-4', Number.NaN],
  ])('reads %j as lakh', (text, amount) => expect(parseLakh(text)).toBe(amount));

  it.each([
    [4_200_000, '42'],
    [4_250_000, '42.5'],
    [4_512_345, '45.12345'],
    [80_000, '0.8'],
    [1, '0.00001'],
  ])('writes %i in lakh, to the rupee', (amount, text) => {
    expect(lakhOf(amount)).toBe(text);
    expect(parseLakh(text)).toBe(amount);
  });

  const yearly = (min: number | null, max: number | null): MoneyRange => ({
    min,
    max,
    interval: 'year',
  });
  it.each<[MoneyRange, string]>([
    [yearly(4_500_000, 6_000_000), '₹45 to 60 lakh a year'],
    [yearly(4_550_000, 4_550_000), '₹45.5 lakh a year'],
    [yearly(null, 6_000_000), 'Up to ₹60 lakh a year'],
    [yearly(4_500_000, null), 'From ₹45 lakh a year'],
    [yearly(9_000_000, 12_000_000), '₹90 lakh to ₹1.2 crore a year'],
    [yearly(10_000_000, 12_500_000), '₹1 to 1.25 crore a year'],
    [yearly(80_000, 120_000), '₹80,000 to ₹1.2 lakh a year'],
    [{ min: 300_000, max: 300_000, interval: 'project' }, '₹3 lakh for the project'],
    [{ min: 300_000, max: 300_000 }, '₹3 lakh'],
    [
      { min: 2_500_000, max: 3_000_000, interval: 'unstated' },
      '₹25 to 30 lakh (period not stated)',
    ],
    [yearly(null, null), ''],
    // Monthly and shorter pay stays in rupees.
    [{ min: null, max: 400_000, interval: 'month' }, 'Up to ₹4,00,000 a month'],
    [{ min: 9_000, max: 12_000, interval: 'day' }, '₹9,000 to ₹12,000 a day'],
    // Other currencies are never turned into lakh.
    [
      { min: 5_000, max: 7_500, currency: 'USD', interval: 'month' },
      'US$5,000 to US$7,500 a month',
    ],
    [{ min: 50, max: 50, currency: 'EUR', interval: 'hour' }, '€50 an hour'],
  ])('writes %j without losing anything', (range, text) =>
    expect(writeMoney(range)).toEqual({ text, exact: null }),
  );

  it.each<[MoneyRange, string, string]>([
    [
      { min: 90_000, max: 120_000, currency: 'USD', interval: 'year' },
      'US$90k to 120k a year',
      'US$90,000 to US$120,000 a year',
    ],
    [
      { min: 90_000, max: null, currency: 'USD', interval: 'year' },
      'From US$90k a year',
      'From US$90,000 a year',
    ],
    [
      { min: null, max: 92_500, currency: 'EUR', interval: 'year' },
      'Up to €92.5k a year',
      'Up to €92,500 a year',
    ],
    [
      { min: 95_000, max: 95_000, currency: 'GBP', interval: 'year' },
      '£95k a year',
      '£95,000 a year',
    ],
  ])(
    'says thousands of another currency short, with every digit beside it: %j',
    (range, text, exact) => expect(writeMoney(range)).toEqual({ text, exact }),
  );

  it.each<[MoneyRange, string, string]>([
    [yearly(4_512_345, 6_000_000), '₹45.12 to 60 lakh a year', '₹45,12,345 to ₹60,00,000 a year'],
    // Two figures that round to one are said once.
    [yearly(4_500_100, 4_500_200), '₹45 lakh a year', '₹45,00,100 to ₹45,00,200 a year'],
    // Never "₹100 lakh".
    [yearly(9_999_900, 9_999_900), '₹1 crore a year', '₹99,99,900 a year'],
  ])('keeps the exact rupees beside %j', (range, text, exact) => {
    expect(writeMoney(range)).toEqual({ text, exact });
    expect(moneyInWords(range)).toBe(exact);
  });
});
