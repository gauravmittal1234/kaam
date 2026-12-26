import { describe, expect, it } from 'vitest';
import { pay } from './shared';

describe('pay', () => {
  it('drops a figure that is zero once rounded to whole units (seen live: a board posting 0.45)', () => {
    // Both bounds vanish: there is no pay range to speak of.
    expect(pay({ min: 0.3, max: 0.45, currency: 'USD', interval: 'year' })).toBeNull();
    // One bound survives.
    expect(pay({ min: 0.2, max: 90_000, currency: 'USD', interval: 'year' })).toEqual({
      min: null,
      max: 90_000,
      currency: 'USD',
      interval: 'year',
    });
  });

  it('never returns a bound below 1', () => {
    for (const value of [0, -5, 0.49, Number.NaN, Number.POSITIVE_INFINITY, 3e9]) {
      expect(pay({ min: value, max: null, currency: 'INR', interval: 'year' })).toBeNull();
    }
  });
});
