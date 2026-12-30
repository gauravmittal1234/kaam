import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASKS, leastFor, type Need } from './need';
import { plansFor, readyFeatures, type Audience } from './plans';

describe('how much would I need?', () => {
  it('starts at a need that is free, on both sides', () => {
    for (const audience of ['candidate', 'hiring'] as const) {
      const need: Need = Object.fromEntries(
        Object.entries(ASKS).map(([key, { start }]) => [key, start]),
      );
      expect(leastFor(audience, need, 4)).toMatchObject({ passes: [], isShort: false });
    }
  });

  it('names the cheapest that holds the rest, and the week it is needed in', () => {
    const month = leastFor('candidate', { pitch: 4 }, 4);
    expect(month.passes.map((plan) => plan.key)).toEqual(['candidate-30']);
    expect(month).toMatchObject({ starts: [2], isShort: false });
    expect(month.parts[0]).toMatchObject({ total: 16, free: 5, pass: 11 });
    expect(leastFor('candidate', { pitch: 4 }, 12).passes.map((plan) => plan.key)).toEqual([
      'candidate-90',
    ]);
  });

  it('says so when no pass is enough', () => {
    expect(leastFor('candidate', { pitch: 10 }, 12)).toMatchObject({ isShort: true });
  });

  it('gives the answer the website gives', async () => {
    const file = path.resolve(import.meta.dirname, '../../../../site/logic/plans.mjs');
    const site = (await import(/* @vite-ignore */ file)) as {
      leastFor: (
        lists: unknown,
        need: Need,
        weeks: number,
      ) => { price: number; starts: number[]; short: boolean; parts: { none: number }[] };
    };
    const compare = (audience: Audience, need: Need, weeks: number) => {
      const lists = {
        features: readyFeatures(audience).map(({ key, freePerMonth }) => ({
          key,
          free: freePerMonth,
        })),
        plans: plansFor(audience)
          .sort((a, b) => a.days - b.days)
          .map(({ days, extras, pricePaise }) => ({ days, extras, price: pricePaise / 100 })),
      };
      const theirs = site.leastFor(lists, need, weeks);
      const ours = leastFor(audience, need, weeks);
      expect([
        ours.pricePaise / 100,
        ours.starts,
        ours.isShort,
        ours.parts.map((part) => part.none),
      ]).toEqual([
        theirs.price,
        theirs.starts,
        theirs.short,
        theirs.parts.map((part) => part.none),
      ]);
    };
    for (const weeks of [1, 4, 7, 12]) {
      for (const n of [0, 1, 3, 5, 8]) {
        compare('candidate', { pitch: n, prep: n % 3, practice_answer: n * 3 }, weeks);
        compare('hiring', { role_post: n, people_invite: n * 4, scorecard_role: n % 4 }, weeks);
      }
    }
  });
});
