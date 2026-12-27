import { describe, expect, it } from 'vitest';
import { workOut, writeAmount } from './sums';
import type { Guesstimate } from './types';

type Input = Guesstimate['inputs'][number];
const input = (id: string, value: number, unit = 'people'): Input => ({
  id,
  value,
  unit,
  label: id,
  basis: 'assumption',
  reason: 'r',
  sources: [],
});
const step = (
  id: string,
  left: string,
  operation: Guesstimate['steps'][number]['operation'],
  right: string,
  unit = 'people',
) => ({ id, label: id, left, operation, right, unit });

describe('workOut', () => {
  it('treats a percentage as a share, and shows a result in the unit asked for', () => {
    expect(
      workOut(
        [input('a', 1000), input('b', 30, '%')],
        [step('s1', 'a', 'multiply', 'b'), step('s2', 's1', 'divide', 'a', '%')],
      ),
    ).toEqual([300, 30]);
  });

  it.each([
    ['a division by zero', [input('a', 5), input('b', 0)], [step('s', 'a', 'divide', 'b')]],
    ['a number nobody gave', [input('a', 5), input('b', 2)], [step('s', 'a', 'add', 'z')]],
    ['a name used twice', [input('a', 5), input('a', 2)], [step('s', 'a', 'add', 'a')]],
    ['more than 100%', [input('a', 5), input('b', 140, '%')], [step('s', 'a', 'multiply', 'b')]],
    [
      'an input that is never used',
      [input('a', 5), input('b', 2), input('c', 3)],
      [step('s', 'a', 'add', 'b')],
    ],
    ['no steps', [input('a', 5), input('b', 2)], []],
  ])('refuses %s', (_what, inputs, steps) => {
    expect(workOut(inputs, steps)).toBeNull();
  });
});

describe('writeAmount', () => {
  it.each([
    [1_383_000_000, '₹', '₹138 crore'],
    [250_000, 'merchants', '2.5 lakh merchants'],
    [702.49, '₹ per GPU-hour', '₹702 per GPU-hour'],
    [68, '₹ crore', '₹68 crore'],
    [30, '%', '30%'],
    [1.502, 'US$', '1.5 US$'],
  ])('writes %d %s as %s', (value, unit, expected) => {
    expect(writeAmount(value, unit)).toBe(expected);
  });
});
