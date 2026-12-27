/**
 * What waits for the candidate, from every part of Rolish, as one list. It reads other
 * modules through their own indexes and stores nothing. Used by Home and the top bar.
 */
import { listOwnApplications } from '@/modules/hiring';
import { listOwnInterviews } from '@/modules/interviews';
import { listOwnOffers } from '@/modules/offers';
import { listConversations, listTracker } from '@/modules/outreach';
import { listPitches } from '@/modules/pitch';
import { isPrepOn, listPreps } from '@/modules/prep';
import { nextSteps, type NextStep } from './steps';

export type { NextStep } from './steps';

export async function listNextSteps(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<NextStep[]> {
  const [offers, interviews, conversations, applications, tracker, pitches, preps] =
    await Promise.all([
      listOwnOffers(userId),
      listOwnInterviews(userId, { now }),
      listConversations(userId),
      listOwnApplications(userId),
      listTracker(userId),
      listPitches(userId),
      listPreps(userId),
    ]);
  return nextSteps(
    {
      offers,
      interviews,
      conversations,
      applications,
      tracked: tracker.items,
      pitches,
      preps,
      canPrepare: isPrepOn(),
    },
    now,
  );
}

/** The numbers beside the sections: one for each thing that waits. */
export function countSteps(steps: NextStep[]): { applications: number; messages: number } {
  const messages = steps.filter((step) => step.section === 'messages').length;
  return { applications: steps.length - messages, messages };
}
