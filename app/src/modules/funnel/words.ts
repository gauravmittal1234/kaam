import type { NextStep } from '@/modules/next-steps';
import type { Counts, Step, Target } from './targets';

/** What is said about a step: what the number is, what is usual, and the one thing to do. */

export interface StepWords {
  title: string;
  about: string;
}

const count = (value: number, one: string, many = `${one}s`) =>
  `${value.toLocaleString('en-IN')} ${value === 1 ? one : many}`;

export function describeStep(
  step: Step,
  counts: Counts,
  target: Target,
  /** Interviews and offers they added themselves: real, but no application here led to them. */
  outside: { interviews: number; offers: number } = { interviews: 0, offers: 0 },
): StepWords {
  const value = counts[step];
  const applications = `about ${target.applied.toLocaleString('en-IN')} applications`;
  switch (step) {
    case 'applied':
      return {
        title: value === 0 ? 'Nothing sent yet' : `${count(value, 'application')} sent`,
        about: target.isOwnRate
          ? `About 1 in ${target.perInterview} of yours reaches an interview. Most end here. That is usual.`
          : `Usually about 1 in ${target.perInterview} reaches an interview. Most applications end here. That is usual.`,
      };
    case 'replied':
      return {
        title: value === 0 ? 'No reply yet' : `${count(value, 'application')} got a reply`,
        about:
          counts.interview > value
            ? 'No published figure, so no target. An interview set up elsewhere counts under Interview only.'
            : 'No published figure says how many to expect, so there is no target here.',
      };
    case 'interview':
      if (value === 0 && outside.interviews > 0) {
        return {
          title: 'None from these applications',
          about: `${count(outside.interviews, 'interview')} you added yourself: not counted here.`,
        };
      }
      return {
        title:
          value === 0 ? 'No interview yet' : `${count(value, 'application')} reached an interview`,
        about:
          value === 0
            ? `One usually takes about ${target.perInterview} applications.`
            : `About ${target.interview} usually lead to one offer. Not going further is normal.`,
      };
    case 'offer':
      if (value === 0 && outside.offers > 0) {
        return {
          title: 'None from these applications',
          about: `${count(outside.offers, 'offer')} you added yourself: not counted here.`,
        };
      }
      return {
        title: value === 0 ? 'No offer yet' : `${count(value, 'offer')} reached`,
        about:
          value === 0
            ? `One usually takes about ${target.interview} interviews, from ${applications}.`
            : 'Compare the whole offer before you sign, and keep the others moving until then.',
      };
  }
}

export interface StepAction {
  label: string;
  href: string;
}

/** What waits for them at each step, or else where to go. Always a screen that exists. */
export function stepActions(
  waiting: NextStep[],
  counts: Counts,
  { canPrepare }: { canPrepare: boolean },
): Record<Step, StepAction> {
  const find = (labels: Record<string, string>): StepAction | null => {
    for (const step of waiting) {
      const kind = Object.keys(labels).find((name) => step.key.startsWith(`${name}-`));
      if (kind) return { label: labels[kind] as string, href: step.href };
    }
    return null;
  };
  const jobs = { label: 'Find a job to pitch', href: '/matches' };
  return {
    applied: find({ send: 'Send your approved pitch', review: 'Review your pitch' }) ?? jobs,
    replied:
      find({
        reply: 'Read the reply',
        message: 'Read the message',
        answer: 'Answer the reply',
        'follow-up': 'Approve a follow-up',
      }) ?? (counts.applied > 0 ? { label: 'See your applications', href: '/tracker' } : jobs),
    interview:
      find({ times: 'Choose a time', interview: 'Get ready for it' }) ??
      (canPrepare
        ? { label: 'Prepare for interviews', href: '/prep' }
        : { label: 'See your interviews', href: '/offers' }),
    offer: find({ offer: 'Answer your offer' }) ?? {
      label: counts.offer > 0 ? 'See your offers' : 'Interviews and offers',
      href: '/offers',
    },
  };
}
