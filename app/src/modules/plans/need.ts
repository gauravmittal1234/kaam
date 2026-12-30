import {
  plansFor,
  readyFeatures,
  type Audience,
  type Feature,
  type FeatureKey,
  type Plan,
} from './plans';

/**
 * What a search needs, week by week, and the least that covers it. The website answers the same
 * question with site/logic/plans.mjs: need.test.ts holds the two together.
 */

/** Where each one comes from, in the order they are used. */
export type Source = 'free' | 'pass' | 'none';
export type Need = Partial<Record<FeatureKey, number>>;

/** Free ones start again after this many weeks. */
const WEEKS_IN_MONTH = 4;
export const MOST_WEEKS = 12;

/** What the bars ask: the most in one week, and where each starts. A start that is free. */
export const ASKS: Partial<Record<FeatureKey, { label: string; most: number; start: number }>> = {
  pitch: { label: 'Pitches in a week', most: 12, start: 1 },
  prep: { label: 'Interviews to prepare for', most: 5, start: 0 },
  practice_answer: { label: 'Practice answers', most: 30, start: 3 },
  role_post: { label: 'New roles in a week', most: 8, start: 1 },
  people_invite: { label: 'Invitations to people', most: 30, start: 2 },
  scorecard_role: { label: 'Roles with a scorecard', most: 8, start: 0 },
};

export interface Part {
  feature: Feature;
  total: number;
  free: number;
  pass: number;
  none: number;
  weeks: Source[][];
}

export interface Least {
  passes: Plan[];
  pricePaise: number;
  /** The week each pass is bought in, from 1. */
  starts: number[];
  /** One for each thing, the main one first. */
  parts: Part[];
  /** Even these passes leave something short. */
  isShort: boolean;
}

/** A pass starts in the week something runs short, and runs for its whole weeks. */
export function drawWeeks(features: Feature[], need: Need, weeks: number, passes: Plan[]) {
  const drawn = features.map((): Source[][] => []);
  const free = new Map<FeatureKey, number>();
  const waiting = [...passes];
  const running: { until: number; left: Plan['extras'] }[] = [];
  const starts: number[] = [];

  const take = (key: FeatureKey, week: number): Source => {
    const freeLeft = free.get(key) ?? 0;
    if (freeLeft > 0) {
      free.set(key, freeLeft - 1);
      return 'free';
    }
    let pass = running.find((one) => week < one.until && (one.left[key] ?? 0) > 0);
    const next = pass ? undefined : waiting.shift();
    if (next) {
      starts.push(week + 1);
      pass = { until: week + Math.floor(next.days / 7), left: { ...next.extras } };
      running.push(pass);
    }
    const left = pass?.left[key] ?? 0;
    if (!pass || left <= 0) return 'none';
    pass.left[key] = left - 1;
    return 'pass';
  };

  for (let week = 0; week < weeks; week += 1) {
    if (week % WEEKS_IN_MONTH === 0) {
      for (const feature of features) free.set(feature.key, feature.freePerMonth);
    }
    features.forEach(({ key }, index) => {
      drawn[index]?.push(Array.from({ length: need[key] ?? 0 }, () => take(key, week)));
    });
  }
  return { drawn, starts };
}

/** Nothing, one short pass, two short ones in turn, or the long one: the cheapest that is enough. */
export function leastFor(audience: Audience, need: Need, weeks: number): Least {
  const features = readyFeatures(audience);
  const [short, long] = plansFor(audience).sort((a, b) => a.days - b.days);
  if (!short || !long) throw new Error('There are no two passes to choose from.');
  const tries = [[], [short], [short, short], [long]]
    .map((passes: Plan[]) => ({
      passes,
      pricePaise: passes.reduce((sum, plan) => sum + plan.pricePaise, 0),
    }))
    .sort((a, b) => a.pricePaise - b.pricePaise);
  const answers = tries.map(({ passes, pricePaise }): Least => {
    const { drawn, starts } = drawWeeks(features, need, weeks, passes);
    const parts = features.map((feature, index): Part => {
      const all = drawn[index] ?? [];
      const count = (source: Source) => all.flat().filter((one) => one === source).length;
      return {
        feature,
        total: all.flat().length,
        free: count('free'),
        pass: count('pass'),
        none: count('none'),
        weeks: all,
      };
    });
    return { passes, pricePaise, starts, parts, isShort: parts.some((part) => part.none > 0) };
  });
  const found = answers.find((one) => !one.isShort) ?? answers[answers.length - 1];
  if (!found) throw new Error('There is nothing to choose from.');
  return found;
}
