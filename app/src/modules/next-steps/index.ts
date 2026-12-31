/**
 * What waits for the candidate, from every part of Rolish, as one list. It reads other
 * modules through their own indexes and stores nothing. Used by Home and the top bar.
 */
import { isNotetakerOn } from '@/modules/notetaker';
import { listDuePromises } from '@/modules/debrief';
import { listOwnApplications } from '@/modules/hiring';
import { listOwnInterviews } from '@/modules/interviews';
import { listOwnOffers } from '@/modules/offers';
import { listConversations, listTracker, mailState } from '@/modules/outreach';
import { listOwnInvitations } from '@/modules/people';
import { getWriterChoice, listPitches } from '@/modules/pitch';
import { listPitchRoutes } from '@/modules/pitch-routes';
import { isPrepOn, listPreps } from '@/modules/prep';
import { listDueReminders } from '@/modules/reminders';
import { listDuePeople } from '@/modules/saved-jobs';
import { isStanding, nextSteps, type NextStep } from './steps';

export {
  isDraft,
  isNews,
  isPerson,
  isStanding,
  quietLine,
  titleBeside,
  type NextStep,
} from './steps';

export async function listNextSteps(
  userId: number,
  {
    now = new Date(),
    withStanding = false,
  }: {
    now?: Date;
    /** Also a shortlist that has been seen: Home keeps it. Elsewhere its own row says it. */
    withStanding?: boolean;
  } = {},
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
    promises,
    invitations,
    writer,
    people,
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
    listDuePromises(userId, { now }),
    listOwnInvitations(userId),
    getWriterChoice(userId),
    listDuePeople(userId, { now }),
  ]);
  const unsent = pitches.filter((pitch) => ['needs_review', 'approved'].includes(pitch.status));
  const routes = await listPitchRoutes(
    userId,
    unsent.map((pitch) => pitch.roleId),
    { now },
  );
  const steps = nextSteps(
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
      promises,
      invitations,
      people,
      canPrepare: isPrepOn(),
      isForOwnAi: writer === 'own_ai',
      canRecord: isNotetakerOn(),
      isGmailLost: mail.state === 'needs_reconnect',
    },
    now,
  );
  return withStanding ? steps : steps.filter((step) => !isStanding(step));
}

/** One job added by hand is one row, however many interviews and offers it has. */
const rowOf = (step: NextStep): string =>
  /^(offer|times|interview|went)-/.test(step.key) ? step.about.trim().toLowerCase() : step.key;

/**
 * The numbers beside the sections: one for each application or conversation that waits, however
 * many steps it has, so that the number is how many rows ask for something when it is opened.
 *
 * A message to answer is in both, on purpose. Applications counts the application, because it
 * waits for the person and stands under "Needs you" there; Messages is where the answer is
 * written, and its mark says which section to open for it. An answer clears both at once.
 * An invitation to talk is on no application yet, so it counts on Messages alone.
 */
export function countSteps(steps: NextStep[]): { applications: number; messages: number } {
  const count = (isCounted: (step: NextStep) => boolean) =>
    new Set(
      steps
        .filter((step) => isCounted(step) && !isStanding(step))
        .map((step) => (step.pitchId === null ? rowOf(step) : step.pitchId)),
    ).size;
  return {
    applications: count(
      ({ section, pitchId }) =>
        section === 'applications' || (section === 'messages' && pitchId !== null),
    ),
    messages: count(({ section }) => section === 'messages'),
  };
}
