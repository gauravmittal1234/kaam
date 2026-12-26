import { describe, expect, it } from 'vitest';
import { formatRupees, parseRupees, shortRupees } from './rupees';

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
});
