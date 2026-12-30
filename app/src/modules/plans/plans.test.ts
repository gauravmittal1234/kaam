import { describe, expect, it } from 'vitest';
import {
  FEATURES,
  featureOf,
  fullUseCostPaise,
  netPaise,
  PLANS,
  plansFor,
  readyFeatures,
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
