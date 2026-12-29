import { describe, expect, it } from 'vitest';
import { NOTHING_SHARED, sharedFactsSchema, sharedText, sharedTextInFull } from './shared-facts';

describe('what a candidate shares besides the pitch', () => {
  it('says what was not shared on the application, and nothing of it in the list', () => {
    expect(sharedText(NOTHING_SHARED)).toEqual([]);
    expect(sharedTextInFull(NOTHING_SHARED)).toEqual([
      'Notice period: not shared',
      'City: not shared',
    ]);
    expect(sharedTextInFull({ noticeDays: 0, city: 'Pune', isOpenToMove: true })).toEqual([
      'Can join immediately',
      'Pune',
      'Open to moving',
    ]);
  });

  it('takes only these three facts, tidied', () => {
    const facts = { noticeDays: 30, city: '  New \n Delhi ', isOpenToMove: false };
    expect(sharedFactsSchema.parse({ ...facts, currentPay: 1 })).toEqual({
      noticeDays: 30,
      city: 'New Delhi',
      isOpenToMove: false,
    });
    expect(sharedFactsSchema.parse({ ...facts, city: '  ' }).city).toBeNull();
    expect(sharedFactsSchema.safeParse({ ...facts, noticeDays: -1 }).success).toBe(false);
    expect(sharedFactsSchema.safeParse({ ...facts, city: 'x'.repeat(81) }).success).toBe(false);
  });
});
