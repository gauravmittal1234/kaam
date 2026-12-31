import { z } from 'zod';
import { HOME_CURRENCY, PAY_CURRENCIES } from '@/lib/currencies';
import { ENGAGEMENTS, MAX_CONTRACT_MONTHS, WORK_TERMS } from '@/lib/engagement';
import { errors } from '@/lib/errors';
import { indiaDate, isDay } from '@/lib/india-time';
import { readInput, typedText } from '@/lib/typed-text';
import { DOUBTS } from './doubts';
import {
  ESOP_LIMIT,
  MAX_AMOUNT,
  NOTE_LIMIT,
  amountsProblem,
  teamOfferProblem,
  type OfferTerms,
} from './types';

/** What people type about an offer, checked. Amounts are whole rupees. */

const amount = (what: string) =>
  z
    .number({ message: `Enter ${what} in whole rupees.` })
    .int(`Enter ${what} in whole rupees.`)
    .min(0, `Enter ${what} in whole rupees.`)
    .max(MAX_AMOUNT, `Check ${what}: it is over ₹100 crore.`)
    .nullable();
const day = (what: string) =>
  z
    .string({ message: `Enter ${what} as a date.` })
    .refine(isDay, `Enter ${what} as a date.`)
    .nullable();

const NOT_READ = { message: 'Check the offer details and try again.' };
const terms = {
  engagement: z.enum(ENGAGEMENTS, { message: 'Choose the kind of work.' }),
  // A team here pays in rupees.
  currency: z.literal(HOME_CURRENCY).default(HOME_CURRENCY),
  fixedYearly: amount('the fixed pay'),
  variableYearly: amount('the variable pay'),
  joiningBonus: amount('the joining bonus'),
  esopText: typedText(ESOP_LIMIT, 'the ESOP description'),
  rate: amount('the rate'),
  ratePeriod: z
    .enum(['month', 'day', 'project'], { message: 'Choose what the rate is for.' })
    .nullable(),
  lengthMonths: z
    .number({ message: 'Enter how many months.' })
    .int('Enter how many months.')
    .min(1, 'Enter how many months.')
    .max(MAX_CONTRACT_MONTHS, `Enter how many months, up to ${MAX_CONTRACT_MONTHS}.`)
    .nullable(),
  startDate: day('the start date'),
  answerBy: day('the answer-by date'),
  note: typedText(NOTE_LIMIT, 'the note'),
};
const offerSchema = z.strictObject(terms, NOT_READ);
const outsideSchema = z.strictObject(
  {
    pitchId: z.number().int().positive().max(2_147_483_647).optional(),
    companyName: typedText(200, 'the company'),
    roleTitle: typedText(300, 'the role'),
    ...terms,
    engagement: z.enum(WORK_TERMS, { message: 'Choose the kind of work.' }),
    currency: z
      .enum(PAY_CURRENCIES, { message: 'Choose one of the listed currencies.' })
      .default(HOME_CURRENCY),
  },
  NOT_READ,
);

type Terms = Omit<z.output<typeof offerSchema>, 'engagement' | 'currency'> &
  Pick<OfferTerms, 'engagement' | 'currency'>;

function checkTerms<T extends Terms>(offer: T): T {
  const yearly = offer.fixedYearly ?? offer.variableYearly ?? offer.joiningBonus;
  if (offer.engagement === 'full_time') {
    if (offer.rate !== null || offer.ratePeriod !== null || offer.lengthMonths !== null) {
      throw errors.validation('A full-time offer has pay for a year, not a rate or a length.');
    }
    const wrong = amountsProblem(offer);
    if (wrong) throw errors.validation(wrong);
    return offer;
  }
  if (yearly !== null) {
    throw errors.validation('Only full-time work has pay for a year. This has a rate.');
  }
  const wrongRate = amountsProblem(offer);
  if (wrongRate) throw errors.validation(wrongRate);
  if (offer.engagement !== 'project' && offer.ratePeriod === 'project') {
    throw errors.validation('This kind of work is paid per month or per day.');
  }
  if (offer.engagement === 'contract') {
    if (offer.lengthMonths === null) throw errors.validation('Enter how many months it lasts.');
  }
  return offer;
}

export function readOffer(input: unknown, now: Date) {
  const offer = checkTerms(readInput(offerSchema, input));
  const problem = teamOfferProblem(offer, indiaDate(now));
  if (problem) throw errors.validation(problem);
  return offer;
}

export function readOutsideOffer(input: unknown) {
  const offer = checkTerms(readInput(outsideSchema, input));
  if (offer.pitchId === undefined && (!offer.companyName || !offer.roleTitle)) {
    throw errors.validation('Enter the company and the role.');
  }
  return offer;
}

/** What the hiring team decided along with the terms. Asked for only where it matters. */
const choicesSchema = z.strictObject(
  {
    /** What looked like a slip and is meant. See `doubtsOf`. */
    meant: z.array(z.enum(DOUBTS)).max(DOUBTS.length).default([]),
    /** What becomes of interviews still to come. */
    interviews: z.enum(['keep', 'cancel']).nullable().default(null),
  },
  NOT_READ,
);
export type OfferChoices = z.input<typeof choicesSchema>;
export const readChoices = (input: unknown) => readInput(choicesSchema, input);
