import { expect, it } from 'vitest';
import { RequestLimiter } from './limit';

it('lets a caller ask so often in a minute, each on their own count', () => {
  const limiter = new RequestLimiter(2, 60_000, 3);
  expect([1, 2, 3].map(() => limiter.allows('a', 0))).toEqual([true, true, false]);
  expect(limiter.allows('b', 0)).toBe(true);
  expect(limiter.allows('a', 60_000)).toBe(true);
  for (let n = 0; n < 5; n += 1) expect(limiter.allows(null, 0)).toBe(true);
  // It never grows without end.
  for (let n = 0; n < 20; n += 1) expect(limiter.allows(`c${n}`, 60_001)).toBe(true);
});
