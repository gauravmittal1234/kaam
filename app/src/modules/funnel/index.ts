/**
 * A candidate's funnel: how many of their applications reached each step, against what is
 * usual for one offer. Counts are real, read from what other modules recorded through
 * their own indexes. Only the role type and weekly goal are stored here.
 */
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { listOwnStages } from '@/modules/hiring';
import { listOwnInterviews } from '@/modules/interviews';
import { roleFamilyOf } from '@/modules/matching';
import { listOwnOffers } from '@/modules/offers';
import { listSentApplications } from '@/modules/outreach';
import { getPreferences } from '@/modules/profile';
import { ROLE_TYPES, WEEKLY_GOAL, WEEKS_SHOWN, type RoleType } from './rates';
import { countSteps, reachedSteps, type Reached } from './reached';
import { funnelGoals } from './schema';
import type { Counts } from './targets';
import { countWeeks, type Week } from './weeks';

export type { Reached } from './reached';

export interface FunnelView {
  counts: Counts;
  roleType: RoleType;
  /** False: guessed from the titles they want, or `operations` when those say nothing. */
  isRoleTypeChosen: boolean;
  isRoleTypeKnown: boolean;
  weeklyGoal: number;
  /** Applications that went out, by week, the current week last. */
  weeks: Week[];
  /** Newest first, with the steps each one reached. */
  applications: Reached[];
  /** Interviews and offers of no application that went out: they are not in the counts. */
  unlinked: { interviews: number; offers: number };
}

/** The kinds of role matching knows by title, in the words used here. */
const TYPE_OF_FAMILY: Record<string, RoleType> = {
  customer: 'support',
  legal: 'operations',
  retail: 'sales',
  hospitality: 'operations',
  health: 'operations',
};

export function guessRoleType(titles: string[]): RoleType | null {
  for (const title of titles) {
    const family = roleFamilyOf(title);
    if (!family) continue;
    const type = TYPE_OF_FAMILY[family] ?? ROLE_TYPES.find((item) => item === family);
    if (type) return type;
  }
  return null;
}

export async function getFunnelView(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<FunnelView> {
  const [sent, hiring, interviews, offers, preferences, [goals]] = await Promise.all([
    listSentApplications(userId),
    listOwnStages(userId),
    listOwnInterviews(userId, { now }),
    listOwnOffers(userId, { now }),
    getPreferences(userId),
    getDb().select().from(funnelGoals).where(eq(funnelGoals.userId, userId)).limit(1),
  ]);
  const applications = reachedSteps({ sent, hiring, interviews, offers });
  const counted = new Set(applications.map((item) => item.pitchId));
  const isCounted = (item: { pitchId: number | null }) =>
    item.pitchId !== null && counted.has(item.pitchId);
  const known = goals?.roleType ?? guessRoleType(preferences.roleTitles);
  return {
    counts: countSteps(applications),
    roleType: known ?? 'operations',
    isRoleTypeChosen: Boolean(goals?.roleType),
    isRoleTypeKnown: known !== null,
    weeklyGoal: goals?.weeklyGoal ?? WEEKLY_GOAL.usual,
    weeks: countWeeks(
      applications.map((item) => item.day),
      now,
      WEEKS_SHOWN,
    ),
    applications,
    unlinked: {
      interviews: interviews.filter((item) => !isCounted(item) && item.status !== 'cancelled')
        .length,
      offers: offers.filter((item) => !isCounted(item)).length,
    },
  };
}

/** Whether they chose a goal of their own, rather than the usual one that is shown until then. */
export async function hasWeeklyGoal(userId: number): Promise<boolean> {
  const [goals] = await getDb()
    .select({ weeklyGoal: funnelGoals.weeklyGoal })
    .from(funnelGoals)
    .where(eq(funnelGoals.userId, userId))
    .limit(1);
  return (goals?.weeklyGoal ?? null) !== null;
}

const goalsSchema = z
  .strictObject({
    roleType: z.enum(ROLE_TYPES, { error: 'Choose one of the listed role types.' }).optional(),
    weeklyGoal: z
      .number({ error: 'Choose a number of applications a week.' })
      .int('Choose a whole number of applications a week.')
      .min(WEEKLY_GOAL.min, `Choose at least ${WEEKLY_GOAL.min} a week.`)
      .max(WEEKLY_GOAL.max, `Choose at most ${WEEKLY_GOAL.max} a week.`)
      .optional(),
  })
  .refine((goals) => goals.roleType !== undefined || goals.weeklyGoal !== undefined, {
    message: 'There is nothing to save.',
  });

/** Keep what the caller chose. What is left out stays as it was. */
export async function saveFunnelGoals(userId: number, input: unknown): Promise<void> {
  const parsed = goalsSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check what you chose.');
  }
  const chosen = parsed.data;
  await getDb()
    .insert(funnelGoals)
    .values({ userId, ...chosen })
    .onConflictDoUpdate({ target: funnelGoals.userId, set: { ...chosen, updatedAt: new Date() } });
}
