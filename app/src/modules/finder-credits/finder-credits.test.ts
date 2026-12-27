import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db';
import { finderCredits } from '@/lib/db/schema';
import { resetDatabase } from '@/test/db';
import { creditsLeft, MonthlyCredits } from './index';

const NOON = new Date('2026-12-27T06:30:00Z');
const at = (iso: string) => () => new Date(iso);

beforeEach(() => resetDatabase());

describe('the monthly credits of the email finder', () => {
  it('never lets requests made at the same moment take more than the month holds', async () => {
    const credits = new MonthlyCredits(5, () => NOON);
    const holds = await Promise.all(Array.from({ length: 12 }, () => credits.reserve(1)));
    expect(holds.filter((hold) => hold !== null)).toHaveLength(5);
    expect(await creditsLeft(5, NOON)).toBe(0);
  });

  it('refuses a request that needs more than is left, and takes a smaller one', async () => {
    const credits = new MonthlyCredits(3, () => NOON);
    expect(await credits.reserve(2)).not.toBeNull();
    expect(await credits.reserve(2)).toBeNull();
    expect(await credits.reserve(1)).not.toBeNull();
  });

  it('gives back what a request did not use, parts of a credit included', async () => {
    const credits = new MonthlyCredits(2, () => NOON);
    await (await credits.reserve(1))!.settle(0);
    expect(await creditsLeft(2, NOON)).toBe(2);
    await (await credits.reserve(1))!.settle(0.5);
    expect(await creditsLeft(2, NOON)).toBe(1.5);
  });

  it('counts what was really used when that is more than was held', async () => {
    const credits = new MonthlyCredits(5, () => NOON);
    await (await credits.reserve(1))!.settle(4);
    expect(await creditsLeft(5, NOON)).toBe(1);
  });

  it('starts again with the month in India, and settles in the month it was held in', async () => {
    const december = new MonthlyCredits(1, at('2026-12-31T18:29:00Z'));
    const hold = await december.reserve(1);
    expect(await december.reserve(1)).toBeNull();
    // 00:00 on 1 January in India, still December in UTC.
    const january = new MonthlyCredits(1, at('2026-12-31T18:30:00Z'));
    expect(await january.reserve(1)).not.toBeNull();
    await hold!.settle(0);
    const rows = await getDb()
      .select({ month: finderCredits.month, used: finderCredits.creditsUsed })
      .from(finderCredits)
      .orderBy(finderCredits.month);
    expect(rows).toEqual([
      { month: '2026-12-01', used: 0 },
      { month: '2027-01-01', used: 1 },
    ]);
  });

  it('allows nothing when it is zero', async () => {
    expect(await new MonthlyCredits(0, () => NOON).reserve(1)).toBeNull();
  });
});
