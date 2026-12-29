import { describe, expect, it } from 'vitest';
import {
  drawNeed,
  FEATURES,
  featureOf,
  fullUseCostPaise,
  netPaise,
  planOf,
  PLANS,
  plansFor,
  readyFeatures,
  whatCovers,
  type FeatureKey,
} from './plans';

describe('what is sold', () => {
  it.each(PLANS.map((plan) => [plan.key, plan] as const))(
    '%s brings in more than it costs when every bit of it is used',
    (_, plan) => {
      // What is not ready yet is counted as well, so that turning it on cannot make a loss.
      expect(netPaise(plan.pricePaise)).toBeGreaterThan(fullUseCostPaise(plan));
    },
  );

  it('sells only what the buyer can use, and something that is ready', () => {
    for (const plan of PLANS) {
      const extras = Object.keys(plan.extras) as FeatureKey[];
      expect(extras.every((key) => featureOf(key).audience === plan.audience)).toBe(true);
      expect(extras.some((key) => featureOf(key).isReady)).toBe(true);
      expect(Object.values(plan.extras).every((n) => Number.isInteger(n) && n > 0)).toBe(true);
    }
    expect(new Set(PLANS.map((plan) => plan.key)).size).toBe(PLANS.length);
  });

  it('leaves something free of every thing it counts', () => {
    expect(FEATURES.every((feature) => feature.freePerMonth > 0)).toBe(true);
  });

  it('never gives less for the money in the longer pass', () => {
    for (const audience of ['candidate', 'hiring'] as const) {
      const [short, long] = plansFor(audience);
      for (const { key } of readyFeatures(audience)) {
        const each = (plan: typeof short) => plan!.pricePaise / (plan!.extras[key] ?? 0);
        expect(each(long)).toBeLessThanOrEqual(each(short));
      }
    }
  });
});

describe('how much would I need?', () => {
  it('says that free is enough when it is', () => {
    expect(whatCovers('candidate', { perWeek: 1, weeks: 4 })).toMatchObject({
      kind: 'free',
      total: 4,
      weeks: [['free'], ['free'], ['free'], ['free']],
    });
    expect(whatCovers('candidate', { perWeek: 1, weeks: 12 }).kind).toBe('free');
  });

  it('names the cheapest pass that holds the rest', () => {
    expect(whatCovers('candidate', { perWeek: 4, weeks: 4 })).toMatchObject({
      kind: 'plan',
      total: 16,
      plan: { key: 'candidate-30' },
    });
    expect(whatCovers('candidate', { perWeek: 4, weeks: 12 })).toMatchObject({
      kind: 'plan',
      plan: { key: 'candidate-90' },
    });
    expect(whatCovers('hiring', { perWeek: 3, weeks: 4 })).toMatchObject({
      plan: { key: 'hiring-30' },
    });
  });

  it('says so when no single pass is enough, and how far it goes', () => {
    expect(whatCovers('candidate', { perWeek: 10, weeks: 12 })).toMatchObject({
      kind: 'short',
      total: 120,
      free: 15,
      pass: 40,
    });
  });

  it('does not count a pass for the weeks after it ends', () => {
    // 25 in all would fit in 5 free, 5 free and 15, but not in the weeks the pass runs.
    const weeks = drawNeed('candidate', { perWeek: 3, weeks: 8 }, planOf('candidate-30') ?? null);
    expect(weeks[0]).toEqual(['free', 'free', 'free']);
    expect(weeks[1]).toEqual(['free', 'free', 'pass']);
    expect(weeks[7]).toEqual(['none', 'none', 'none']);
  });
});
