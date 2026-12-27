import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db';
import { aiSpend } from '@/lib/db/schema';
import { resetDatabase } from '@/test/db';
import { DailyBudget, summariseSpend } from './index';
import { costMicros } from './prices';

const NOON = new Date('2026-12-27T06:30:00Z');
const big = {
  task: 'prep.start',
  model: 'claude-opus-5-6',
  inputUnits: 100_000,
  outputUnits: 30_000,
};

beforeEach(() => resetDatabase());

describe('what a call costs', () => {
  it('uses the list prices, in millionths of a dollar', () => {
    expect(costMicros(big)).toBe(1_000_000);
    expect(costMicros({ ...big, model: 'claude-sonnet-5-6' })).toBe(500_000);
    expect(costMicros({ ...big, model: 'claude-haiku-5-5' })).toBe(25_000);
  });

  it('counts five times as much for Haiku once the input is long', () => {
    const long = { ...big, model: 'claude-haiku-5-5', inputUnits: 100_001, outputUnits: 0 };
    expect(costMicros(long)).toBe(50_001);
  });

  it('adds a cent for each search, and takes an unknown model for the dearest', () => {
    const search = { task: 't', model: 'claude-haiku-5-5', inputUnits: 0, outputUnits: 0 };
    expect(costMicros({ ...search, searches: 5 })).toBe(50_000);
    expect(costMicros({ ...big, model: 'something-new' })).toBe(1_000_000);
  });
});

describe('the daily limit', () => {
  it('lets calls through until the day’s money is spent, and again the next day in India', async () => {
    let now = NOON;
    const budget = new DailyBudget(1.5, () => now);
    await budget.allow('pitch.write');
    await budget.record(big);
    await budget.allow('pitch.write');
    await budget.record(big);
    await expect(budget.allow('pitch.write')).rejects.toMatchObject({ kind: 'over_budget' });
    // 23:59 in India is still today; a minute later is not, though it is the same day in UTC.
    now = new Date('2026-12-27T18:29:00Z');
    await expect(budget.allow('pitch.write')).rejects.toMatchObject({ kind: 'over_budget' });
    now = new Date('2026-12-27T18:30:00Z');
    await budget.allow('pitch.write');
  });

  it('keeps some of the day for CVs and pitches when preparation has had its share', async () => {
    const budget = new DailyBudget(1.6, () => NOON);
    await budget.record(big);
    expect(await budget.hasRoom('prep.start')).toBe(false);
    expect(await budget.hasRoom('pitch.write')).toBe(true);
  });

  it('allows nothing when it is zero', async () => {
    await expect(new DailyBudget(0).allow('pitch.write')).rejects.toMatchObject({
      kind: 'over_budget',
    });
  });

  it('adds calls made at the same moment without losing one', async () => {
    const budget = new DailyBudget(100, () => NOON);
    await Promise.all(Array.from({ length: 8 }, () => budget.record({ ...big, searches: 1 })));
    const rows = await getDb().select().from(aiSpend);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ calls: 8, searches: 8, costMicros: 8 * 1_010_000 });
  });

  it('sums today and this month for the staff desk, the dearest first', async () => {
    const at = (iso: string) => new DailyBudget(100, () => new Date(iso));
    await at('2026-11-30T12:00:00Z').record(big);
    await at('2026-12-02T12:00:00Z').record({ ...big, task: 'pitch.write' });
    await at('2026-12-02T12:00:00Z').record(big);
    await at(NOON.toISOString()).record(big);
    expect(await summariseSpend(NOON)).toEqual({
      today: 1,
      month: 3,
      tasks: [
        { task: 'prep.start', calls: 2, dollars: 2 },
        { task: 'pitch.write', calls: 1, dollars: 1 },
      ],
    });
  });
});
