import { describe, expect, it } from 'vitest';
import { KnownFigures } from './figures';
import { workOut } from './sums';

const known = new KnownFigures(
  '- Revenue was ₹1,383.37 million in FY26, with a margin of 12% [3].',
  '- It has 1.2 million merchants in 45 cities, and grew 2.5x [4].',
);

describe('figures that may be repeated', () => {
  it.each([
    'Revenue was ₹1,383.37 million in FY26.',
    'Revenue was ₹138.3 crore, or ₹138 crore, in FY26.',
    'It keeps 12 per cent as margin.',
    'It serves 12 lakh merchants in 45 cities.',
    'It grew 2.5x.',
    'There are 3 things to say in the first 2 minutes.',
  ])('accepts %s', (text) => {
    expect(known.hasAll(text)).toBe(true);
  });

  it.each([
    ['ten times as much money', 'Revenue was ₹1,383.37 crore.'],
    ['a share turned into money', 'The loss was ₹12 crore.'],
    ['a year turned into a share', 'The margin was 26%.'],
    ['an amount in words', 'It has two hundred crore of debt.'],
    ['a small sum nobody gave', 'It raised ₹5 crore.'],
    ['the number of a source', 'It opened 4% more shops.'],
    ['a different figure', 'It is in 46 cities.'],
  ])('refuses %s', (_what, text) => {
    expect(known.hasAll(text)).toBe(false);
  });

  it('compares an input of an estimate with its unit', () => {
    expect(known.hasValue(138.3, '₹ crore')).toBe(true);
    expect(known.hasValue(1_200_000, 'merchants')).toBe(true);
    expect(known.hasValue(1383.37, '₹ crore')).toBe(false);
    expect(known.hasValue(12, '%')).toBe(true);
  });
});

it('mixes units that carry a size: ₹ crore over people is rupees each', () => {
  const input = { label: 'l', basis: 'assumption' as const, reason: 'r', sources: [] };
  const results = workOut(
    [
      { ...input, id: 'a', value: 138.3, unit: '₹ crore' },
      { ...input, id: 'b', value: 1_200_000, unit: 'customers' },
    ],
    [
      { id: 's1', label: 'x', left: 'a', operation: 'divide', right: 'b', unit: '₹' },
      { id: 's2', label: 'y', left: 's1', operation: 'multiply', right: 'b', unit: '₹ crore' },
    ],
  );
  expect(results?.[0]).toBeCloseTo(1152.5);
  expect(results?.[1]).toBeCloseTo(138.3);
});
