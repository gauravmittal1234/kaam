import { z } from 'zod';
import { errors } from '@/lib/errors';
import { fromIndiaClock } from '@/lib/india-time';
import { readInput, typedText } from '@/lib/typed-text';
import { isPlainHttpsLink } from '@/lib/web-link';
import {
  ATTENDEES_LIMIT,
  CHANGE_NOTE_LIMIT,
  DURATIONS,
  FORMATS,
  MAX_DAYS_AHEAD,
  MAX_SLOTS,
  MIN_NOTICE_MINUTES,
  NOTE_LIMIT,
  OUTSIDE_DURATIONS,
  PLACE_LIMIT,
  type InterviewFormat,
} from './types';

/** What people type about an interview, checked. Times are typed as the clock in India. */

const moment = z.string({ message: 'Enter a date and time.' }).transform((value, context) => {
  const at = fromIndiaClock(value);
  if (at) return at;
  context.addIssue({ code: 'custom', message: 'Enter a date and time for each option.' });
  return z.NEVER;
});

const details = {
  place: typedText(PLACE_LIMIT, 'the link or place'),
  attendees: typedText(ATTENDEES_LIMIT, 'who will be there'),
  note: typedText(NOTE_LIMIT, 'the note'),
};
const lengthOf = (lengths: readonly number[]) =>
  z
    .number({ message: 'Choose how long it will take.' })
    .refine((value) => lengths.includes(value), { message: 'Choose how long it will take.' });
const shape = {
  durationMinutes: lengthOf(DURATIONS),
  format: z.enum(FORMATS, { message: 'Choose how you will meet.' }),
  ...details,
};
const NOT_READ = { message: 'Check the interview details and try again.' };

const proposalSchema = z.strictObject(
  {
    slots: z
      .array(moment, { message: 'Offer at least one time.' })
      .min(1, 'Offer at least one time.')
      .max(MAX_SLOTS, `Offer up to ${MAX_SLOTS} times.`),
    ...shape,
    /** The team already has something at one of these times, and offers it all the same. */
    isOverlapMeant: z.boolean().default(false),
  },
  NOT_READ,
);
const detailsSchema = z.strictObject(details, NOT_READ);
const outsideSchema = z.strictObject(
  {
    pitchId: z.number().int().positive().max(2_147_483_647).optional(),
    companyName: typedText(200, 'the company'),
    roleTitle: typedText(300, 'the role'),
    startsAt: moment,
    ...shape,
    durationMinutes: lengthOf(OUTSIDE_DURATIONS),
  },
  NOT_READ,
);

export function checkPlace(format: InterviewFormat, place: string): void {
  if (format === 'video' && place && !isPlainHttpsLink(place)) {
    throw errors.validation('Enter the video link in full, starting with https://');
  }
  if (format === 'onsite' && !place) throw errors.validation('Enter the address to come to.');
}

export function readProposal(input: unknown, now: Date) {
  const proposal = readInput(proposalSchema, input);
  checkPlace(proposal.format, proposal.place);
  const times = proposal.slots.map((at) => at.getTime());
  if (new Set(times).size < times.length) throw errors.validation('You offered one time twice.');
  if (times.some((at) => at < now.getTime() + MIN_NOTICE_MINUTES * 60_000)) {
    throw errors.validation('Offer times that are at least an hour from now.');
  }
  if (times.some((at) => at > now.getTime() + MAX_DAYS_AHEAD * 86_400_000)) {
    throw errors.validation(`Offer times within the next ${MAX_DAYS_AHEAD} days.`);
  }
  return proposal;
}

export const readDetails = (input: unknown) => readInput(detailsSchema, input);

export function readOutside(input: unknown, now: Date) {
  const outside = readInput(outsideSchema, input);
  if (outside.pitchId === undefined && (!outside.companyName || !outside.roleTitle)) {
    throw errors.validation('Enter the company and the role.');
  }
  if (outside.format === 'video' && outside.place && !isPlainHttpsLink(outside.place)) {
    throw errors.validation('Enter the video link in full, starting with https://');
  }
  if (Math.abs(outside.startsAt.getTime() - now.getTime()) > 366 * 86_400_000) {
    throw errors.validation('Enter a date within a year of today.');
  }
  return outside;
}

export const readChangeNote = (input: unknown) =>
  readInput(typedText(CHANGE_NOTE_LIMIT, 'your note'), input ?? '');
