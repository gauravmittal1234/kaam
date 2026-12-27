import type { OwnOffer } from '@/modules/offers';
import type { PayView } from '@/modules/pay';
import type { PayFact } from './words';

/** Shapes, limits and fixed words for help with an offer. Safe to import from client components. */

export const DRAFTS_PER_DAY = 10;
export const REASONS_LIMIT = 1000;
/** No longer than a message in the thread may be. */
export const COUNTER_LIMIT = 4000;

/** Where a figure stands against a range or against the candidate's own minimum. */
export type AgainstRange = 'below' | 'within' | 'above';
export type AgainstGoal = 'below' | 'meets' | 'above';

export interface OfferQuestion {
  key: string;
  about: 'esop' | 'terms';
  /** Sent word for word when chosen. */
  text: string;
  /** Why it matters. */
  why: string;
}

/** Questions to ask, never a value: what an option is worth cannot be known from an offer. */
export const ESOP_QUESTIONS: OfferQuestion[] = [
  {
    key: 'strike_price',
    about: 'esop',
    text: 'What is the strike price of each option?',
    why: 'It is what you pay to turn an option into a share.',
  },
  {
    key: 'share_of_company',
    about: 'esop',
    text: 'How many options are there, and what share of the company is that when every option and share is counted?',
    why: 'A number of options says little without the total.',
  },
  {
    key: 'vesting',
    about: 'esop',
    text: 'What is the vesting schedule, and how long is the cliff before any options vest?',
    why: 'Options that have not vested are lost when you leave.',
  },
  {
    key: 'exercise_window',
    about: 'esop',
    text: 'If I leave, how long do I have to exercise the options that have vested?',
    why: 'A short window can mean paying quickly or losing them.',
  },
  {
    key: 'buyback_history',
    about: 'esop',
    text: 'Has the company bought back options or shares from employees before, and when?',
    why: 'In a private company there may be no other way to sell.',
  },
  {
    key: 'exercise_tax',
    about: 'esop',
    text: 'How is tax handled when I exercise, and when would I have to pay it?',
    why: 'It can fall due before you can sell. Ask a tax adviser about your own case.',
  },
];
export const TERMS_QUESTIONS: Record<'full_time' | 'rate', OfferQuestion[]> = {
  full_time: [
    {
      key: 'variable_history',
      about: 'terms',
      text: 'How much of the variable pay was paid out last year, and what does it depend on?',
      why: 'Variable pay is not guaranteed.',
    },
    {
      key: 'fixed_parts',
      about: 'terms',
      text: 'What is included in the fixed pay? Are provident fund and gratuity part of it?',
      why: 'They lower what reaches your account each month.',
    },
    {
      key: 'joining_payback',
      about: 'terms',
      text: 'Is there a joining bonus, and would I have to pay it back if I left early?',
      why: 'Many have to be returned within a set time.',
    },
    {
      key: 'notice',
      about: 'terms',
      text: 'What are the probation and notice periods?',
      why: 'They decide how quickly either side can end it.',
    },
  ],
  rate: [
    {
      key: 'payment_days',
      about: 'terms',
      text: 'When are invoices paid, and how many days after I send them?',
      why: 'It decides when the money reaches you.',
    },
    {
      key: 'contract_notice',
      about: 'terms',
      text: 'How can either side end the contract early, and with how much notice?',
      why: 'The full length is not guaranteed unless the contract says so.',
    },
    {
      key: 'expected_days',
      about: 'terms',
      text: 'How many days or hours do you expect, and what happens if the work grows?',
      why: 'Extra work is easier to agree on before you start.',
    },
    {
      key: 'work_ownership',
      about: 'terms',
      text: 'Who owns the work, and may I show it to others later?',
      why: 'You may want it in your portfolio.',
    },
  ],
};

export interface Counter {
  body: string;
  isAiDraft: boolean;
  savedAt: Date;
  sentAt: Date | null;
}

/** For the candidate only. It has no private figure: only where the offer stands. */
export interface OfferHelp {
  offer: OwnOffer;
  /** Pay in postings, when the offer belongs to a role on Rolish. */
  pay: PayView | null;
  /** False when the posting is for another kind of work, or does not say: then nothing is compared. */
  isSameWork: boolean;
  againstPosting: AgainstRange | null;
  againstSimilar: AgainstRange | null;
  /** Fixed pay against the minimum in their preferences. Null when there is none, or for a rate. */
  goal: AgainstGoal | null;
  /** Posted pay in the offer's own period, to mark on the pay bar. */
  postedRange: { low: number | null; high: number | null } | null;
  similarRange: { low: number; high: number } | null;
  /** Sentences about posted pay that a message may use. */
  payFacts: PayFact[];
  /** How the message is signed. */
  name: string | null;
  questions: OfferQuestion[];
  counter: Counter | null;
  /** Where a counter goes: the thread on Rolish, or nowhere from here. */
  sendsTo: 'thread' | null;
}
