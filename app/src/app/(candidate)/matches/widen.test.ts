import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb } from '@/lib/db';
import { getPreferences, savePreferences } from '@/modules/profile';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';

let asha: number;
vi.mock('@/lib/auth', () => ({ requireRole: async () => ({ id: asha, kind: 'candidate' }) }));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
const { widenAction } = await import('./widen');

const WISHES = {
  roleTitles: ['Product Manager'],
  isOpenToRemote: false,
  industries: [],
  fundingStages: [],
  companySizes: [],
  noticePeriodDays: null,
  minimumPayInr: null,
  currentPayInr: null,
};
const places = async () => (await getPreferences(asha)).locations;

beforeEach(async () => {
  await resetDatabase();
  asha = await createTestUser('asha');
});
afterAll(() => closeDb());

describe('a place added with one press', () => {
  it('may be abroad, in one spelling, and only once', async () => {
    await savePreferences(asha, { ...WISHES, locations: ['Pune'] });
    expect((await widenAction({ city: 'London, United Kingdom' })).ok).toBe(true);
    expect((await widenAction({ city: 'London' })).ok).toBe(true);
    expect(await places()).toEqual(['Pune', 'London']);
  });

  it('is refused when nobody knows it, or the list is full', async () => {
    const full = ['Pune', 'Mumbai', 'Chennai', 'Kochi', 'Goa', 'Jaipur', 'Surat', 'Indore'];
    await savePreferences(asha, { ...WISHES, locations: [...full, 'Lucknow', 'Hyderabad'] });
    expect((await widenAction({ city: 'Atlantis' })).ok).toBe(false);
    expect(await widenAction({ city: 'London' })).toMatchObject({
      ok: false,
      error: expect.stringContaining('10 places already'),
    });
    expect(await places()).toHaveLength(10);
  });
});
