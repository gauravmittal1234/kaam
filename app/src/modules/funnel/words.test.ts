import { describe, expect, it } from 'vitest';
import type { NextStep } from '@/modules/next-steps';
import { aheadOf, fillOf, funnelPath, outlineOf } from './shape';
import { projected, STEPS, targetFor } from './targets';
import { describeStep, stepActions } from './words';

const none = { applied: 0, replied: 0, interview: 0, offer: 0 };
const some = { applied: 24, replied: 3, interview: 1, offer: 0 };
const target = targetFor('product', some);
const waits = (key: string, href: string) => ({ key, href }) as NextStep;

describe('what is said about a step', () => {
  it('has no target for replies, and says that most applications end', () => {
    expect(describeStep('replied', some, target).about).toContain('No published figure');
    expect(describeStep('applied', some, target)).toEqual({
      title: '24 applications sent',
      about:
        'Usually about 1 in 28 reaches an interview. Most applications end here. That is usual.',
    });
  });

  it('never promises or blames', () => {
    for (const counts of [none, some]) {
      for (const step of STEPS) {
        const { title, about } = describeStep(step, counts, target);
        expect(`${title} ${about}`).not.toMatch(/you will|behind|only \d|failed|—/i);
      }
    }
  });

  it('offers what waits first, and else a screen that exists', () => {
    const actions = stepActions([waits('answer-7', '/messages/7')], some, { canPrepare: false });
    expect(actions.replied).toEqual({ label: 'Answer the reply', href: '/messages/7' });
    expect(actions.applied.href).toBe('/matches');
    expect(actions.interview.href).toBe('/offers');
    expect(stepActions([], none, { canPrepare: true }).interview.href).toBe('/prep');
  });
});

describe('the shape', () => {
  it('narrows, is true to the numbers, shows one beside hundreds, and is empty where nothing is', () => {
    const outline = outlineOf(target);
    expect([...outline].sort((a, b) => b - a)).toEqual(outline);
    const fill = fillOf(some, target);
    expect(fill[2]).toBeGreaterThan(0);
    // Half as many is half as high.
    expect(fillOf({ applied: 40, replied: 20, interview: 10, offer: 1 }, { applied: 40 })).toEqual([
      1, 0.5, 0.25, 0.05,
    ]);
    expect(fill[3]).toBe(0);
  });

  it('stays in its box however much was sent', () => {
    const many = { applied: 5000, replied: 900, interview: 400, offer: 30 };
    expect(Math.max(...fillOf(many, target))).toBeLessThanOrEqual(1);
    const ahead = aheadOf(projected(40, many, target, 3), many, target);
    expect(Math.max(...ahead)).toBeLessThanOrEqual(1);
    expect(funnelPath([0, 0, 0, 0], { width: 640, height: 160 })).not.toMatch(/NaN|Infinity/);
  });

  it('draws no offer ahead before a whole one is usual', () => {
    expect(aheadOf({ applied: 60, interview: 2, offer: 0.4 }, none, target)[3]).toBe(0);
  });
});

describe('interviews and offers from elsewhere', () => {
  const none = { applied: 4, replied: 0, interview: 0, offer: 0 };
  const target = { ...targetFor('product', none) };
  it('are named at a step that counts none, so an offer that waits is never "no offer"', () => {
    expect(describeStep('offer', none, target, { interviews: 0, offers: 1 })).toEqual({
      title: 'None from these applications',
      about: '1 offer you added yourself: not counted here.',
    });
    expect(describeStep('interview', none, target, { interviews: 2, offers: 0 }).about).toBe(
      '2 interviews you added yourself: not counted here.',
    );
    expect(describeStep('offer', none, target).title).toBe('No offer yet');
  });
});
