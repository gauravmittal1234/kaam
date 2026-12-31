import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { statedYearsNumber } from '@/lib/stated-years';
import { yearsWorked } from '@/lib/work-years';
import { candidatePreferences } from './schema';
import type { ConfirmedProfile } from './types';

/**
 * How many years of work a form gets. The person's own words win over the dates of their jobs,
 * as on their web resume, so a resume and a form never say different things. Where the two
 * differ they are asked once, and their answer wins over both.
 */
export interface FormYears {
  years: number | null;
  /** Both numbers, when they differ. */
  apart: { said: number; counted: number } | null;
  /** They have not said yet which one is right. */
  isAsked: boolean;
}

export async function getFormYears(
  userId: number,
  profile: Pick<ConfirmedProfile, 'headline' | 'summary'> & {
    experience: Parameters<typeof yearsWorked>[0];
  },
  now = new Date(),
): Promise<FormYears> {
  const said = statedYearsNumber([profile.headline, profile.summary]);
  const counted = yearsWorked(profile.experience, now);
  if (said === null || counted === null || said === counted) {
    return { years: said ?? counted, apart: null, isAsked: false };
  }
  const choice = await getYearsChoice(userId);
  return {
    years: choice === 'counted' ? counted : said,
    apart: { said, counted },
    isAsked: choice === null,
  };
}

export async function saveFormYears(userId: number, choice: unknown): Promise<void> {
  if (choice !== 'said' && choice !== 'counted') throw errors.validation('Choose one of the two.');
  const rows = await getDb()
    .update(candidatePreferences)
    .set({ yearsForForms: choice, updatedAt: new Date() })
    .where(eq(candidatePreferences.userId, userId))
    .returning({ id: candidatePreferences.id });
  if (rows.length === 0) {
    throw errors.conflict('Say what you are looking for first, in Preferences.');
  }
}

/** For the copy of their data. */
export async function getYearsChoice(userId: number): Promise<'said' | 'counted' | null> {
  const [row] = await getDb()
    .select({ choice: candidatePreferences.yearsForForms })
    .from(candidatePreferences)
    .where(eq(candidatePreferences.userId, userId))
    .limit(1);
  return row?.choice ?? null;
}
