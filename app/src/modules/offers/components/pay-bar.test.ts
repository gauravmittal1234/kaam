import { describe, expect, it } from 'vitest';
import { payScale } from './PayBar';

describe('the bar for fixed pay', () => {
  it('leaves room on both sides of what the role posts, and lands on whole steps', () => {
    const { from, to, step } = payScale({ low: 4_500_000, high: 6_000_000 }, null);
    expect(from).toBeLessThan(4_500_000);
    expect(to).toBeGreaterThan(6_000_000);
    expect((to - from) % step).toBe(0);
    expect((4_500_000 - from) % step).toBe(0);
  });

  it('holds a figure that is already offered, however far it is from the posted range', () => {
    const { from, to } = payScale({ low: 4_500_000, high: 6_000_000 }, 12_000_000);
    expect(from).toBeLessThan(4_500_000);
    expect(to).toBeGreaterThan(12_000_000);
  });

  it('starts from nothing when nothing is known', () => {
    expect(payScale(null, null)).toEqual({ from: 0, to: 10_000_000, step: 50_000 });
  });
});
