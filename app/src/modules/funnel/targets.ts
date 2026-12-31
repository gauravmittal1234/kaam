import { GROUP_OF, OWN_RATE_FROM, PUBLISHED, ROLE_TYPE_LABEL, type RoleType } from './rates';

/** The sums behind the funnel. Averages, never promises. Safe in the browser. */

export const STEPS = ['applied', 'replied', 'interview', 'offer'] as const;
export type Step = (typeof STEPS)[number];
export const STEP_LABEL: Record<Step, string> = {
  applied: 'Sent',
  replied: 'Heard back',
  interview: 'Interview',
  offer: 'Offer',
};
export type Counts = Record<Step, number>;

export interface Target {
  /** The part of applications that reaches an interview, theirs or the published one. */
  toInterview: number;
  toOffer: number;
  isOwnRate: boolean;
  /** For one offer. Nothing is published about replies, so there is no figure for them. */
  applied: number;
  interview: number;
  /** One interview in about this many applications. */
  perInterview: number;
  /** Where the figures are from, in the words shown beside them. */
  basis: string;
}

const WEEKS_A_MONTH = 52 / 12;

export function targetFor(roleType: RoleType, counts: Counts): Target {
  const published = PUBLISHED[GROUP_OF[roleType]];
  const isOwnRate =
    counts.applied >= OWN_RATE_FROM.applied && counts.interview >= OWN_RATE_FROM.interviews;
  const toInterview = isOwnRate ? counts.interview / counts.applied : published.toInterview;
  const needed = 1 / (toInterview * published.toOffer);
  return {
    toInterview,
    toOffer: published.toOffer,
    isOwnRate,
    // To the nearest five: the rates are not known better than that.
    applied: Math.round(needed / 5) * 5,
    interview: Math.round(1 / published.toOffer),
    perInterview: Math.max(1, Math.round(1 / toInterview)),
    basis: isOwnRate
      ? 'At your own rate'
      : `Usual for ${ROLE_TYPE_LABEL[roleType].toLowerCase()} roles, worldwide`,
  };
}

/** Applications to the next mark at which one more interview is usual. Never zero. */
export const toNextInterview = (applied: number, target: Target): number =>
  target.perInterview - (applied % target.perInterview);

/** Interviews still usual before the next offer. Never zero. */
const interviewsToOffer = (counts: Counts, target: Target): number =>
  target.interview - (counts.interview % target.interview);

/** An offer is near enough to name once this few interviews are left. */
const OFFER_IS_NEAR = 3;

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;

/** The next near mark, never the far one. */
export function headline(counts: Counts, target: Target): string {
  if (counts.applied === 0) {
    return 'Send your first pitch. Your progress to an offer shows here.';
  }
  if (counts.offer > 0) {
    return `You reached ${counts.offer === 1 ? 'an offer' : plural(counts.offer, 'offer')}. Keep the rest moving until you sign.`;
  }
  const left = interviewsToOffer(counts, target);
  if (counts.interview > 0 && left <= OFFER_IS_NEAR) {
    return `${plural(left, 'more interview')} to your next likely offer`;
  }
  return `${plural(toNextInterview(counts.applied, target), 'more application')} to your next likely interview`;
}

/**
 * The headline on Home. A long way to go is said as this week's part of it, which a person can
 * do something about; the whole way is on Your progress.
 */
export function homeHeadline(counts: Counts, target: Target, sent: number, goal: number): string {
  const isFar =
    counts.offer === 0 &&
    !(counts.interview > 0 && interviewsToOffer(counts, target) <= OFFER_IS_NEAR) &&
    toNextInterview(counts.applied, target) > goal;
  if (!isFar || counts.applied === 0) return headline(counts, target);
  return sent < goal
    ? `${plural(goal - sent, 'more application')} to reach your goal this week`
    : 'You reached your goal for this week. Every one more counts.';
}

export interface Pace {
  interviews: string;
  offer: string;
}

/** What so many applications a week usually bring. */
export function paceOf(weekly: number, counts: Counts, target: Target): Pace {
  const monthly = weekly * WEEKS_A_MONTH;
  const interviews = monthly * target.toInterview;
  const applicationsLeft = interviewsToOffer(counts, target) / target.toInterview;
  const months = applicationsLeft / monthly;
  const every = Math.round(1 / interviews);
  const word = counts.offer > 0 ? 'another offer' : 'an offer';
  return {
    interviews:
      interviews >= 0.75
        ? `About ${plural(Math.round(interviews), 'interview')} a month`
        : `About 1 interview every ${plural(Math.max(2, every), 'month')}`,
    offer:
      months < 1.5
        ? `${word} in about a month`
        : months > 24
          ? `${word} in more than 2 years`
          : `${word} in about ${Math.round(months)} months`,
  };
}

/** The same, as short as the handles on the drawing need it. Replies have no published rate. */
export function paceLabels(
  weekly: number,
  counts: Counts,
  target: Target,
): Omit<Record<Step, string>, 'replied'> {
  const pace = paceOf(weekly, counts, target);
  const every = /every (\d+) months/.exec(pace.interviews)?.[1];
  const many = /About (\d+) interview/.exec(pace.interviews)?.[1] ?? '1';
  const months = /in about (\d+|a) months?/.exec(pace.offer)?.[1];
  return {
    applied: `${weekly} a week`,
    interview: every ? `1 in ${every} mo` : `${many} a month`,
    offer: months ? `in ${months === 'a' ? 1 : months} mo` : 'in 2+ years',
  };
}

/** What this week still asks for, against the goal in hand. */
export function weekHeadline(sent: number, goal: number): string {
  if (sent === 0) return `Nothing sent yet, ${goal} to go`;
  return sent < goal ? `${sent} sent, ${goal - sent} to go` : `${sent} sent, goal reached`;
}

/** Where they would usually be after `months` at this pace. Replies have no published rate. */
export function projected(
  weekly: number,
  counts: Counts,
  target: Target,
  months: number,
): Omit<Counts, 'replied'> {
  const more = weekly * WEEKS_A_MONTH * months;
  return {
    applied: counts.applied + more,
    interview: counts.interview + more * target.toInterview,
    offer: counts.offer + more * target.toInterview * target.toOffer,
  };
}

/** The furthest step with something in it: the one they are on now. */
export const currentStep = (counts: Counts): Step =>
  STEPS.findLast((step) => counts[step] > 0) ?? 'applied';
