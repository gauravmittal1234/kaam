import { indiaDate, writeDay } from '@/lib/india-time';
import type { OwnAiRule } from '@/lib/own-ai-rule';
import type { PaymentsMode } from '@/lib/payments-mode';
import type { Allowance } from './allowance';
import {
  countOf,
  FOUNDING,
  planOf,
  plansFor,
  readyFeatures,
  REFUND_LINE,
  REMIND_DAYS_BEFORE,
  TAX_LINE,
  type Audience,
} from './plans';

/** Words and figures about a pass. Safe to import from client components. */

/** "₹2,499" */
export const formatRupees = (paise: number): string =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const FOUNDING_NAME = 'Founding offer';

export const planName = (pass: { plan: string; days: number; kind?: string }): string =>
  pass.kind === 'granted' ? FOUNDING_NAME : (planOf(pass.plan)?.name ?? `${pass.days}-day pass`);

/** It ends at midnight, so the last day is the one before. */
export const lastDayOf = (pass: { endsAt: Date | null }): string =>
  pass.endsAt ? writeDay(indiaDate(new Date(pass.endsAt.getTime() - 1))) : '';

/** After an amount, wherever the money is not real. */
export const testMark = (mode: PaymentsMode): string => (mode === 'live' ? '' : ' (test payment)');

export const testNote = (mode: PaymentsMode): string | null =>
  mode === 'live' || mode === 'off'
    ? null
    : 'Payments are being tested. Nobody is charged, and a test pass stops counting when real payments start.';

/** "2 roles, 3 invitations and 1 scorecard" */
export const listOf = (parts: string[]): string =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

export const A_PASS_ADDS = 'A pass adds more';

/**
 * How many are left, beside the thing that uses one. The same words wherever it stands. Null where
 * nothing is counted for them.
 */
export function leftText({ feature, left, free, passes, gifts }: Allowance): string | null {
  if (left === null) return null;
  const fromPass = left - free.left - gifts.left;
  const source = passes.some((pass) => pass.left > 0 && !pass.isGrant)
    ? 'your pass'
    : 'the founding offer';
  if (gifts.left > 0) {
    if (gifts.left === left) return `${countOf(feature, left)} left, from an invite.`;
    const parts = [
      free.left > 0 ? `${free.left} free this month` : null,
      fromPass > 0 ? `${fromPass} from ${source}` : null,
      `${gifts.left} from an invite`,
    ].filter((part) => part !== null);
    return `${countOf(feature, left)} left: ${listOf(parts)}.`;
  }
  if (fromPass > 0 && free.left > 0) {
    return `${countOf(feature, left)} left: ${free.left} free this month, ${fromPass} from ${source}.`;
  }
  if (fromPass > 0) return `${countOf(feature, fromPass)} left from ${source}.`;
  if (free.left === 0) return `No free ${feature.many} left this month.`;
  if (free.left === 1 && free.limit > 1) return `Your last free ${feature.one} this month.`;
  return `${free.left} of ${countOf(feature, free.limit)} left, free this month.`;
}

/** For everybody: does a pitch written by the person's own AI use one up? */
export const OWN_AI_COUNTS: Record<OwnAiRule, string> = {
  never: 'A pitch your own AI writes is not counted, with or without a pass.',
  without_pass:
    'A pitch your own AI writes uses one too, but not while you have a pass: then it is not counted.',
  always: 'A pitch your own AI writes uses one too, with or without a pass.',
};

/** What a pass changes about it. Null where it changes nothing. */
export const ownAiWithPass = (audience: Audience, rule: OwnAiRule): string | null =>
  audience === 'candidate' && rule === 'without_pass'
    ? 'Pitches your own AI writes are not counted while it is on.'
    : null;

export interface Question {
  asked: string;
  answer: string;
}

/** What people ask before they pay. Every number comes from plans.ts. */
export function questionsFor(audience: Audience, ownAi: OwnAiRule): Question[] {
  const isTeam = audience === 'hiring';
  const features = readyFeatures(audience);
  const free = listOf(features.map((feature) => countOf(feature, feature.freePerMonth)));
  const lengths = listOf(plansFor(audience).map((plan) => String(plan.days)));
  return [
    {
      asked: isTeam ? 'Do we have to pay?' : 'Do I have to pay?',
      answer: `No. The free plan has no end date. Each month it gives ${free}. ${
        isTeam
          ? 'Reading, answering and hiring everyone who applies is free, however many they are.'
          : 'Finding jobs, sending, replies, your resume, interviews and offers are free, with no count.'
      }`,
    },
    isTeam
      ? {
          asked: 'Who can use a pass?',
          answer:
            'Everyone on your team with a checked work email. The pass belongs to the company, not to who paid.',
        }
      : {
          asked: 'Does paying get me seen first?',
          answer:
            'No. A pass changes nothing about how companies see you, your matches or your place in any list. It only adds more of the things on this page.',
        },
    { asked: 'Can I get my money back?', answer: REFUND_LINE },
    {
      asked: 'Does a pass renew?',
      answer: `Never. You pay once, for ${lengths.replace(' and ', ' or ')} days, and it ends by itself. We write to you ${REMIND_DAYS_BEFORE} days before. We cannot charge you a second time.`,
    },
    {
      asked: 'What happens when it ends?',
      answer: `Everything you made stays yours to open and use. What is free each month goes on. Extra ones you did not use end with the pass.${
        ownAiWithPass(audience, ownAi) ? ' New pitches your own AI writes are counted again.' : ''
      }`,
    },
    {
      asked: 'What uses one up?',
      answer: features
        .map((feature) => feature.counts)
        .concat(isTeam ? [] : OWN_AI_COUNTS[ownAi], 'What is free is used first, then the pass.')
        .join(' '),
    },
    {
      asked: 'Can I buy a second pass?',
      answer:
        'Yes. Its days are added after the pass you have, and its extra ones can be used at once.',
    },
    {
      asked: 'Do I get a tax invoice?',
      answer: TAX_LINE
        ? `You get a receipt. ${TAX_LINE}.`
        : 'You get a receipt you can print. It is not a tax invoice. The price you see is all you pay.',
    },
  ];
}

export const FOUNDING_TERMS = {
  gives: `What two 90-day team passes add, for ${FOUNDING.months} months`,
  reply: `Every applicant gets an answer within ${FOUNDING.replyDays} working days`,
} as const;
