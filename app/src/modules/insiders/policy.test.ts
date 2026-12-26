import { describe, expect, it } from 'vitest';
import { SESSION_KINDS } from './constants';
import { settlementFor, type SettlementCause } from './policy';

const startsAt = new Date('2027-01-02T13:30:00Z');
const before = (hours: number, extraMs = 0) =>
  new Date(startsAt.getTime() - hours * 3_600_000 + extraMs);
const settle = (cause: SettlementCause, at: Date, over = {}) =>
  settlementFor({ cause, at, startsAt, pricePaise: 60_000, payoutPaise: 42_000, ...over });

describe('the refund policy', () => {
  it.each<[string, SettlementCause, Date, number, number]>([
    ['it took place', 'completed', before(-1), 0, 42_000],
    ['the candidate cancels in good time', 'candidate_cancelled', before(48), 60_000, 0],
    ['the candidate cancels exactly 24 hours before', 'candidate_cancelled', before(24), 60_000, 0],
    ['the candidate cancels a moment later', 'candidate_cancelled', before(24, 1), 30_000, 21_000],
    [
      'the candidate cancels at the last minute',
      'candidate_cancelled',
      before(0, -1),
      30_000,
      21_000,
    ],
    ['the insider cancels, however late', 'insider_cancelled', before(0, -1), 60_000, 0],
    ['Rolish cancels', 'rolish_cancelled', before(1), 60_000, 0],
    ['the candidate did not come', 'candidate_no_show', before(-1), 0, 42_000],
    ['the insider did not come', 'insider_no_show', before(-1), 60_000, 0],
  ])('when %s', (_name, cause, at, refundPaise, payoutPaise) => {
    expect(settle(cause, at)).toEqual({ refundPaise, payoutPaise });
  });

  it('gives everything back when the insider asked to move, however late the candidate cancels', () => {
    expect(settle('candidate_cancelled', before(1), { moveRequested: true })).toEqual({
      refundPaise: 60_000,
      payoutPaise: 0,
    });
  });

  it('never splits a paisa, and never pays out more than Rolish keeps', () => {
    for (const pricePaise of [1, 3, 59_999, 60_001]) {
      const payoutPaise = Math.floor(pricePaise * 0.7);
      const half = settle('candidate_cancelled', before(1), { pricePaise, payoutPaise });
      expect(Number.isInteger(half.refundPaise) && Number.isInteger(half.payoutPaise)).toBe(true);
      expect(half.refundPaise * 2).toBeGreaterThanOrEqual(pricePaise);
      expect(half.payoutPaise).toBeLessThanOrEqual(pricePaise - half.refundPaise);
    }
    for (const kind of SESSION_KINDS) {
      expect(kind.payoutPaise).toBeLessThan(kind.pricePaise);
      expect(Number.isInteger(kind.pricePaise) && Number.isInteger(kind.payoutPaise)).toBe(true);
    }
  });
});
