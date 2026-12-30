import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { setUpPitchWorld } from '@/test/pitch';
import { getFormYears, saveFormYears } from './index';

const NOW = new Date('2026-12-30T07:00:00Z');
const job = (startYear: number) => ({
  company: 'Lantern Labs',
  title: 'Product Manager',
  location: null,
  startYear,
  startMonth: 1,
  endYear: null,
  endMonth: null,
  isCurrent: true,
  highlights: [],
});
const wrote = (headline: string | null, summary: string | null = null) => ({
  headline,
  summary,
  experience: [job(2019)],
});
let me: number;
beforeEach(async () => {
  me = (await setUpPitchWorld()).asha;
});
afterAll(() => closeDb());

describe('the years that forms get', () => {
  it('are counted when the person states none', async () => {
    expect(await getFormYears(me, wrote('Product Manager'), NOW)).toEqual({
      years: 8,
      apart: null,
      isAsked: false,
    });
  });

  it('are their own words first, and where the dates differ they are asked once', async () => {
    const mine = wrote('Product manager with 6 years in payments');
    const apart = { said: 6, counted: 8 };
    expect(await getFormYears(me, mine, NOW)).toEqual({ years: 6, apart, isAsked: true });
    await saveFormYears(me, 'counted');
    expect(await getFormYears(me, mine, NOW)).toEqual({ years: 8, apart, isAsked: false });
    await saveFormYears(me, 'said');
    expect(await getFormYears(me, mine, NOW)).toEqual({ years: 6, apart, isAsked: false });
    await expect(saveFormYears(me, 'more')).rejects.toThrow(/Choose one/);
  });

  it('are not asked about when both say the same', async () => {
    const mine = wrote(null, 'Eight years in payments and checkout.');
    expect((await getFormYears(me, mine, NOW)).isAsked).toBe(false);
  });
});
