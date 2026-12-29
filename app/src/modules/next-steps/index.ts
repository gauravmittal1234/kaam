/**
 * What waits for the candidate, from every part of Rolish, as one list. It reads other
 * modules through their own indexes and stores nothing. Used by Home and the top bar.
 */
import { listOwnApplications } from '@/modules/hiring';
import { listOwnInterviews } from '@/modules/interviews';
import { listOwnOffers } from '@/modules/offers';
import { listConversations, listTracker, mailState } from '@/modules/outreach';
import { listPitches } from '@/modules/pitch';
import { listPitchRoutes } from '@/modules/pitch-routes';
import { isPrepOn, listPreps } from '@/modules/prep';
import { listDueReminders } from '@/modules/reminders';
import { nextSteps, type NextStep } from './steps';

export { isNews, type NextStep } from './steps';

export async function listNextSteps(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<NextStep[]> {
  const [
    offers,
    interviews,
    conversations,
    applications,
    tracker,
    pitches,
    preps,
    mail,
    reminders,
  ] = await Promise.all([
    listOwnOffers(userId),
    listOwnInterviews(userId, { now }),
    listConversations(userId),
    listOwnApplications(userId),
    listTracker(userId),
    listPitches(userId),
    listPreps(userId),
    mailState(userId),
    listDueReminders(userId, { now }),
  ]);
  const unsent = pitches.filter((pitch) => ['needs_review', 'approved'].includes(pitch.status));
  const routes = await listPitchRoutes(
    userId,
    unsent.map((pitch) => pitch.roleId),
    { now },
  );
  return nextSteps(
    {
      routes,
      offers,
      interviews,
      conversations,
      applications,
      tracked: tracker.items,
      pitches,
      preps,
      reminders,
      canPrepare: isPrepOn(),
      isGmailLost: mail.state === 'needs_reconnect',
    },
    now,
  );
}

/**
 * The numbers beside the sections: one for each application or conversation that waits, however
 * many steps it has, so that the number is how many rows ask for something when it is opened.
 */
export function countSteps(steps: NextStep[]): { applications: number; messages: number } {
  const count = (section: NextStep['section']) =>
    new Set(
      steps
        .filter((step) => step.section === section)
        .map((step) => (step.pitchId === null ? step.key : step.pitchId)),
    ).size;
  return { applications: count('applications'), messages: count('messages') };
}
