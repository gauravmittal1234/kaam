import type { IconName } from '@/components/ui';
import { daysAway, indiaDate, writeNearDay, writeNearMoment } from '@/lib/india-time';
import type { DuePromise } from '@/modules/debrief';
import type { OwnApplication } from '@/modules/hiring';
import type { OwnInterview } from '@/modules/interviews';
import type { OwnOffer } from '@/modules/offers';
import type { ConversationSummary, TrackerItem } from '@/modules/outreach';
import { isEnded, RECONNECT_PATH } from '@/modules/outreach/types';
import type { OwnInvitation } from '@/modules/people';
import type { PitchSummary } from '@/modules/pitch';
import { isReadyForOwnAi, READY_FOR_OWN_AI } from '@/modules/pitch/format';
import { shortDay, type PitchRoute } from '@/modules/pitch-routes/types';
import type { PrepSummary } from '@/modules/prep';
import type { Reminder } from '@/modules/reminders';
import type { DuePerson } from '@/modules/saved-jobs/types';

/** One thing that waits for the candidate. */
export interface NextStep {
  /** Unique in a list, for React and for tests. */
  key: string;
  /**
   * Where it is done. An application's own step counts on Applications, a message on Messages and
   * on its application too. What concerns the account belongs to neither.
   */
  section: 'applications' | 'messages' | 'account';
  /** The application it belongs to. Null: none, or one that is not on Rolish. */
  pitchId: number | null;
  icon: IconName;
  title: string;
  /** Where the application stands, in a few words, when "Needs your review" would mislead. */
  state?: string;
  /** The role and the company. Untrusted text: shown as text only. */
  about: string;
  /** A deadline or a time, when there is one. */
  when: string | null;
  isUrgent: boolean;
  action: string;
  href: string;
  /** An interview that is over: it is answered where it stands, with one of three buttons. */
  asksAbout?: number;
}

export interface Facts {
  offers: OwnOffer[];
  interviews: OwnInterview[];
  conversations: ConversationSummary[];
  applications: OwnApplication[];
  tracked: TrackerItem[];
  pitches: PitchSummary[];
  /** How each pitch that has not gone can go, by role. Left out: nothing is known of it. */
  routes?: ReadonlyMap<number, PitchRoute>;
  preps: PrepSummary[];
  /** Those whose day has come. */
  reminders: Reminder[];
  /** People on saved jobs whom they asked to be reminded of, whose day has come. */
  people?: DuePerson[];
  /** What was promised in an interview, from their own notes, whose day has come. */
  promises?: DuePromise[];
  /** Hiring teams that found them and ask to talk. */
  invitations?: OwnInvitation[];
  canPrepare: boolean;
  /** Their own AI writes: a follow-up that comes due waits for them, not for us. */
  isForOwnAi?: boolean;
  /** Rolish can take the notes of an interview. */
  canRecord?: boolean;
  /** Google ended the connection to their Gmail. */
  isGmailLost: boolean;
}

/** The good news a hiring team can give. That it is not moving forward is never on this list. */
const NEWS: Partial<Record<NonNullable<OwnApplication['stage']>, string>> = {
  shortlisted: 'You are shortlisted',
  interview: 'You moved to the interview stage',
  offer: 'You moved to the offer stage',
  hired: 'You are marked as hired',
};

/** The side panel lists these people itself, with a button to be done with them. */
export const isPerson = (step: Pick<NextStep, 'key'>): boolean => step.key.startsWith('person-');

/** News is to be seen, not done: it is gone once the application has been opened. */
export const isNews = (step: Pick<NextStep, 'key'>): boolean => step.key.startsWith('news-');

/**
 * A shortlist that has been seen. Home keeps it until the stage changes; it is no news any
 * more and nothing waits on it, so no badge counts it.
 */
export const isStanding = (step: Pick<NextStep, 'key'>): boolean =>
  step.key.startsWith('shortlist-');

/** From here on it is time to sit down, not to prepare. */
const SOON_MS = 10 * 60_000;
/** This long after it began, the way to the recorder still stands on Home. */
const JUST_BEGUN_MS = 15 * 60_000;

/** How long an interview that is over is asked about, and when "Waiting" is asked again. */
const ASKED_FOR_MS = 30 * 24 * 60 * 60 * 1000;
const ASKED_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
/** The last moment of a day in India, "2026-12-28". */
const endOfDay = (day: string) => Date.parse(`${day}T23:59:59+05:30`);
/** How long before an interview Rolish says "prepare". */
const PREPARE_WITHIN_MS = 14 * DAY_MS;

const aboutOf = (item: { roleTitle: string; companyName: string }) =>
  [item.roleTitle, item.companyName].filter(Boolean).join(' · ');

/**
 * A step's title where the company already stands beside it: "Answer the offer", not "Answer the
 * offer from Lanternfish".
 */
export function titleBeside(title: string, companyName: string): string {
  const end = [' from ', ' with '].map((word) => `${word}${companyName}`);
  const found = end.find((each) => title.endsWith(each));
  return found ? title.slice(0, -found.length) : title;
}

/** A draft that has not gone. Several say the same thing, and only the job tells them apart. */
export const isDraft = (step: Pick<NextStep, 'key'>): boolean =>
  /^(send|review|own-ai|failed)-/.test(step.key);

/**
 * The line under a step's title, with each thing said once: a title that names the company is
 * not followed by the company again.
 */
export function quietLine(step: Pick<NextStep, 'title' | 'about'>): string {
  const parts = step.about.split(' · ');
  return parts.length > 1 && step.title.includes(parts.at(-1) as string)
    ? parts.slice(0, -1).join(' · ')
    : step.about;
}

/**
 * What waits for the candidate, most pressing first: a lost mailbox, since nothing goes out
 * and no reply shows without it, an offer to answer, a time to choose,
 * an interview to prepare for, news from a hiring team, a shortlist to prepare for, someone who
 * wrote back, and then their own drafts. Facts
 * only: nothing is on the list because it would be good for them.
 */
export function nextSteps(facts: Facts, now: Date): NextStep[] {
  const steps: NextStep[] = [];
  /** What has a day of its own: whichever comes first is first, an interview or an offer. */
  const dated: { at: number; step: NextStep }[] = [];

  if (facts.isGmailLost) {
    steps.push({
      key: 'reconnect-gmail',
      section: 'account',
      pitchId: null,
      icon: 'alert',
      title: 'Reconnect Gmail',
      about: 'Google ended the connection. Nothing can be sent and no new reply shows here.',
      when: null,
      isUrgent: true,
      action: 'Reconnect Gmail',
      href: RECONNECT_PATH,
    });
  }

  const open = facts.offers
    .filter((offer) => offer.status === 'open' && !offer.isPastDue && !offer.isOnHold)
    .sort((a, b) => (a.answerBy ?? '9999').localeCompare(b.answerBy ?? '9999'));
  for (const offer of open) {
    dated.push({
      // With no day to answer by, it is the most pressing there is.
      at: offer.answerBy ? endOfDay(offer.answerBy) : 0,
      step: {
        key: `offer-${offer.id}`,
        section: 'applications',
        pitchId: offer.pitchId,
        icon: 'star',
        title: `Answer the offer from ${offer.companyName}`,
        about: aboutOf(offer),
        when: offer.answerBy ? `Answer by ${writeNearDay(offer.answerBy, now)}` : null,
        isUrgent:
          offer.answerBy !== null &&
          offer.answerBy <= indiaDate(new Date(now.getTime() + 2 * DAY_MS)),
        action: 'See the offer',
        href: `/offers/${offer.id}`,
      },
    });
  }

  const own = (interview: OwnInterview) =>
    interview.pitchId === null ? '/offers' : `/tracker/${interview.pitchId}`;
  for (const interview of facts.interviews) {
    const slots = interview.slots.filter((slot) => !slot.isPast);
    if (interview.status !== 'proposed' || interview.isOnHold || slots.length === 0) continue;
    dated.push({
      at: slots[0]?.startsAt.getTime() ?? 0,
      step: {
        key: `times-${interview.id}`,
        section: 'applications',
        pitchId: interview.pitchId,
        icon: 'calendar',
        title: 'Choose a time for your interview',
        about: aboutOf(interview),
        when: `${slots.length} ${slots.length === 1 ? 'time' : 'times'} offered, the first ${writeNearMoment(slots[0]?.startsAt as Date, now)}`,
        isUrgent: (slots[0]?.startsAt.getTime() ?? 0) - now.getTime() < 2 * DAY_MS,
        action: 'Choose a time',
        href: own(interview),
      },
    });
  }

  for (const interview of facts.interviews) {
    const wait = (interview.startsAt?.getTime() ?? Infinity) - now.getTime();
    if (interview.status !== 'booked' || interview.isOnHold) continue;
    if (wait > SOON_MS || wait < -JUST_BEGUN_MS) continue;
    const minutes = Math.ceil(wait / 60_000);
    dated.push({
      at: (interview.startsAt as Date).getTime(),
      step: {
        key: `interview-${interview.id}`,
        section: 'applications',
        pitchId: interview.pitchId,
        icon: 'calendar',
        title:
          minutes > 0
            ? `${interview.companyName} in ${minutes === 1 ? '1 minute' : `${minutes} minutes`}`
            : `Your interview with ${interview.companyName} has begun`,
        about: aboutOf(interview),
        when: writeNearMoment(interview.startsAt as Date, now),
        isUrgent: true,
        action: facts.canRecord ? 'Get the recorder ready' : 'See the details',
        href: facts.canRecord ? `/notetaker/record?interview=${interview.id}` : own(interview),
      },
    });
  }

  const booked = facts.interviews
    .filter(
      (interview) =>
        interview.status === 'booked' &&
        interview.startsAt !== null &&
        interview.startsAt.getTime() - now.getTime() > SOON_MS &&
        interview.startsAt.getTime() - now.getTime() < PREPARE_WITHIN_MS,
    )
    .sort((a, b) => (a.startsAt as Date).getTime() - (b.startsAt as Date).getTime());
  for (const interview of booked) {
    const prep = facts.preps.find(
      (item) => item.startsAt?.getTime() === interview.startsAt?.getTime(),
    );
    const canStart = prep === undefined && facts.canPrepare;
    dated.push({
      at: (interview.startsAt as Date).getTime(),
      step: {
        key: `interview-${interview.id}`,
        section: 'applications',
        pitchId: interview.pitchId,
        icon: 'calendar',
        title: canStart
          ? `Prepare for your interview with ${interview.companyName}`
          : `Interview with ${interview.companyName}`,
        about: aboutOf(interview),
        when: `${writeNearMoment(interview.startsAt as Date, now)}, ${daysAway(interview.startsAt as Date, now)}`,
        isUrgent: (interview.startsAt as Date).getTime() - now.getTime() < 2 * DAY_MS,
        action: prep ? 'Open your preparation' : canStart ? 'Prepare' : 'See the details',
        href: prep
          ? `/prep/${prep.id}`
          : canStart
            ? `/prep/new?interview=${interview.id}`
            : own(interview),
      },
    });
  }

  const isOver = (pitchId: number | null) =>
    pitchId !== null &&
    (facts.tracked.some(
      (item) => item.pitchId === pitchId && (isEnded(item.stage) || item.stage === 'offer'),
    ) ||
      facts.offers.some((offer) => offer.pitchId === pitchId));
  for (const interview of facts.interviews) {
    if (interview.status !== 'booked' || interview.isOnHold || !interview.startsAt) continue;
    const since = now.getTime() - (interview.endsAt ?? interview.startsAt).getTime();
    if (since < 0 || since > ASKED_FOR_MS || isOver(interview.pitchId)) continue;
    const isAnswered =
      interview.outcome === 'waiting' && interview.outcomeAt
        ? now.getTime() - interview.outcomeAt.getTime() < ASKED_AGAIN_MS
        : Boolean(interview.outcome);
    // A later one with them says by itself that it moved on.
    const isFollowed = facts.interviews.some(
      (other) =>
        other.id !== interview.id &&
        other.status !== 'cancelled' &&
        aboutOf(other) === aboutOf(interview) &&
        (other.startsAt === null || other.startsAt > (interview.startsAt as Date)),
    );
    if (isAnswered || isFollowed) continue;
    dated.push({
      at: interview.startsAt.getTime(),
      step: {
        key: `went-${interview.id}`,
        section: 'applications',
        pitchId: interview.pitchId,
        icon: 'calendar',
        title: `How did it go with ${interview.companyName}?`,
        about: aboutOf(interview),
        when: `Interview on ${writeNearDay(indiaDate(interview.startsAt), now)}`,
        isUrgent: false,
        action: 'Say how it went',
        href: own(interview),
        asksAbout: interview.id,
      },
    });
  }

  // What is over is asked about after what is still to come.
  const isPast = (step: NextStep) => step.asksAbout !== undefined;
  steps.push(
    ...dated
      .sort((a, b) => Number(isPast(a.step)) - Number(isPast(b.step)) || a.at - b.at)
      .map(({ step }) => step),
  );

  for (const item of facts.invitations ?? []) {
    if (!item.needsAnswer) continue;
    const isAsked = item.status === 'waiting';
    steps.push({
      key: `invitation-${item.invitationId}`,
      section: 'messages',
      pitchId: null,
      icon: isAsked ? 'star' : 'chat',
      title: isAsked
        ? `${item.companyName} invites you to talk`
        : `${item.companyName} wrote to you`,
      about: aboutOf(item),
      when: null,
      isUrgent: false,
      action: isAsked ? 'Read and answer' : 'Answer',
      href: `/messages/invitations/${item.invitationId}`,
    });
  }

  const prepared = (item: OwnApplication): Pick<NextStep, 'action' | 'href'> =>
    facts.canPrepare
      ? { action: 'Prepare', href: `/tracker/${item.pitchId}#prep` }
      : { action: 'See your application', href: `/tracker/${item.pitchId}` };
  for (const item of facts.applications) {
    const stage = item.unseenStage?.stage;
    const title = stage && NEWS[stage];
    // The interview or the offer itself says more than the stage does.
    const isSaid =
      (stage === 'interview' &&
        facts.interviews.some(
          (each) => each.pitchId === item.pitchId && each.status !== 'cancelled',
        )) ||
      (stage === 'offer' && facts.offers.some((each) => each.pitchId === item.pitchId));
    if (!title || item.isOnHold || isSaid) continue;
    steps.push({
      key: `news-${item.applicationId}`,
      section: 'applications',
      pitchId: item.pitchId,
      icon: 'star',
      title,
      about: aboutOf(item),
      when: null,
      isUrgent: false,
      ...(stage === 'shortlisted'
        ? prepared(item)
        : { action: 'See your application', href: `/tracker/${item.pitchId}` }),
    });
  }

  for (const item of facts.applications) {
    const isOver = facts.tracked.some(
      (each) => each.pitchId === item.pitchId && isEnded(each.stage),
    );
    const isMeeting = facts.interviews.some(
      (each) => each.pitchId === item.pitchId && each.status !== 'cancelled',
    );
    if (item.stage !== 'shortlisted' || item.unseenStage || item.isOnHold) continue;
    if (isOver || isMeeting) continue;
    steps.push({
      key: `shortlist-${item.applicationId}`,
      section: 'applications',
      pitchId: item.pitchId,
      icon: 'star',
      title: 'You are shortlisted',
      about: aboutOf(item),
      when: null,
      isUrgent: false,
      ...prepared(item),
    });
  }

  for (const reminder of facts.reminders) {
    const item = facts.tracked.find((each) => each.pitchId === reminder.pitchId);
    if (!item || isEnded(item.stage)) continue;
    steps.push({
      key: `reminder-${item.pitchId}`,
      section: 'applications',
      pitchId: item.pitchId,
      icon: 'bell',
      title: 'You asked to be reminded',
      about: aboutOf(item),
      when: reminder.note,
      isUrgent: false,
      action: 'Open',
      href: `/tracker/${item.pitchId}`,
    });
  }

  for (const person of facts.people ?? []) {
    steps.push({
      key: `person-${person.id}`,
      section: 'account',
      pitchId: null,
      icon: 'bell',
      title: `Get back to ${person.name}`,
      about: aboutOf(person),
      when: person.note,
      isUrgent: false,
      action: 'Open the job',
      href: `/matches/${person.roleId}#known-people`,
    });
  }

  for (const promise of facts.promises ?? []) {
    const today = indiaDate(now);
    steps.push({
      key: `promise-${promise.id}`,
      section: 'account',
      pitchId: promise.pitchId,
      icon: 'check',
      title: promise.isMine
        ? `You promised ${promise.companyName}`
        : `${promise.companyName} promised you`,
      about: promise.what,
      when:
        promise.dueOn && promise.dueOn < today
          ? `Since ${writeNearDay(promise.dueOn, now)}`
          : 'Today',
      isUrgent: promise.isMine,
      action: 'See your notes',
      href: `/notetaker/notes/${promise.debriefId}`,
    });
  }

  for (const item of facts.applications) {
    if (item.unreadMessages === 0) continue;
    steps.push({
      key: `message-${item.applicationId}`,
      section: 'messages',
      pitchId: item.pitchId,
      icon: 'chat',
      title: `${item.companyName} sent you a message`,
      about: item.roleTitle,
      when: null,
      isUrgent: false,
      action: 'Read it',
      href: `/messages/hiring/${item.applicationId}`,
    });
  }
  for (const item of facts.conversations) {
    if (item.unreadCount === 0) continue;
    steps.push({
      key: `reply-${item.pitchId}`,
      section: 'messages',
      pitchId: item.pitchId,
      icon: 'chat',
      title: `${item.companyName} replied to you`,
      about: item.roleTitle,
      when: null,
      isUrgent: false,
      action: 'Read the reply',
      href: `/messages/${item.pitchId}`,
    });
  }

  // Read, and still the candidate's turn: it stays until they answer or say it needs none.
  for (const item of facts.applications) {
    if (item.unreadMessages > 0 || !item.needsAnswer) continue;
    steps.push({
      key: `answer-hiring-${item.applicationId}`,
      section: 'messages',
      pitchId: item.pitchId,
      icon: 'chat',
      title: `Answer ${item.companyName}`,
      about: item.roleTitle,
      when: null,
      isUrgent: false,
      action: 'Answer',
      href: `/messages/hiring/${item.applicationId}`,
    });
  }
  for (const item of facts.conversations) {
    if (item.unreadCount > 0 || !item.needsAnswer) continue;
    steps.push({
      key: `answer-${item.pitchId}`,
      section: 'messages',
      pitchId: item.pitchId,
      icon: 'chat',
      title: `Answer ${item.companyName}`,
      about: item.roleTitle,
      when: null,
      isUrgent: false,
      action: 'Answer',
      href: `/messages/${item.pitchId}`,
    });
  }

  const pitchStep = (
    item: { pitchId: number; roleTitle: string; companyName: string },
    kind: string,
    rest: Pick<NextStep, 'icon' | 'title' | 'action' | 'href'> & Pick<Partial<NextStep>, 'state'>,
  ) =>
    steps.push({
      key: `${kind}-${item.pitchId}`,
      section: 'applications',
      pitchId: item.pitchId,
      about: aboutOf(item),
      when: null,
      isUrgent: false,
      ...rest,
    });
  for (const item of facts.tracked) {
    if (item.draftsToApprove === 0) continue;
    pitchStep(item, 'follow-up', {
      icon: 'text',
      title: item.hasNextPerson
        ? 'An address did not work. Write to the next person'
        : item.draftsToApprove === 1
          ? 'Approve a follow-up'
          : 'Approve your follow-ups',
      action: 'Review',
      href: `/tracker/${item.pitchId}`,
    });
  }
  for (const item of facts.isForOwnAi ? facts.tracked : []) {
    if (item.draftsToApprove > 0 || !item.nextFollowUpAt || item.nextFollowUpAt > now) continue;
    pitchStep(item, 'follow-up-due', {
      icon: 'clock',
      title: 'A follow-up is due. Have your AI write it',
      action: 'Get the brief',
      href: `/tracker/${item.pitchId}#follow-ups`,
    });
  }
  const went = new Set(
    facts.tracked
      .filter((item) => item.sentAt ?? item.appliedAt ?? item.selfSent)
      .map((item) => item.pitchId),
  );
  const waiting = facts.pitches
    .filter((pitch) => !went.has(pitch.id))
    .map((pitch) => ({ ...pitch, pitchId: pitch.id }));
  // Never "send it" for one that cannot go today: from when, or where they can send it.
  const inTheWay = (
    pitch: PitchSummary,
  ): { title: string; state: string; action: string } | null => {
    const route = facts.routes?.get(pitch.roleId);
    if (route?.opensOn)
      return {
        title: `Your pitch can go from ${shortDay(route.opensOn)}`,
        state: `Can go from ${shortDay(route.opensOn)}`,
        action: 'Read it',
      };
    return route?.kind === 'none' && route.applyUrl
      ? {
          title: 'Your pitch is ready to apply with on their page',
          state: 'Apply on their page',
          action: 'Open it',
        }
      : null;
  };
  for (const pitch of waiting.filter((item) => item.status === 'approved')) {
    pitchStep(pitch, 'send', {
      icon: 'send',
      ...(inTheWay(pitch) ?? { title: 'Send the pitch you approved', action: 'Open and send' }),
      href: `/pitches/${pitch.id}`,
    });
  }
  for (const pitch of waiting.filter((item) => item.status === 'needs_review')) {
    pitchStep(pitch, 'review', {
      icon: 'text',
      ...(inTheWay(pitch) ?? { title: 'Review your pitch', action: 'Review' }),
      href: `/pitches/${pitch.id}`,
    });
  }
  for (const pitch of waiting.filter(isReadyForOwnAi)) {
    pitchStep(pitch, 'own-ai', {
      icon: 'copy',
      title: READY_FOR_OWN_AI,
      state: 'Ready for your AI',
      action: 'Open it',
      href: `/pitches/${pitch.id}`,
    });
  }
  for (const pitch of waiting.filter((item) => item.status === 'failed')) {
    pitchStep(pitch, 'failed', {
      icon: 'alert',
      title: 'A pitch did not finish',
      action: 'Try again',
      href: `/pitches/${pitch.id}`,
    });
  }
  return steps;
}
