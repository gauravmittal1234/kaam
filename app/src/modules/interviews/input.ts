import { z } from 'zod';
import { errors } from '@/lib/errors';
import { fromIndiaClock } from '@/lib/india-time';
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
  PLACE_LIMIT,
  type InterviewFormat,
} from './types';

/** What people type about an interview, checked. Times are typed as the clock in India. */

const typed = (limit: number, what: string) =>
  z
    .string({ message: `Check ${what}.` })
    .transform((value) =>
      value
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .trim(),
    )
    .pipe(z.string().max(limit, `Keep ${what} under ${limit} characters.`));

const moment = z.string({ message: 'Enter a date and time.' }).transform((value, context) => {
  const at = fromIndiaClock(value);
  if (at) return at;
  context.addIssue({ code: 'custom', message: 'Enter a date and time for each option.' });
  return z.NEVER;
});

const details = {
  place: typed(PLACE_LIMIT, 'the link or place'),
  attendees: typed(ATTENDEES_LIMIT, 'who will be there'),
  note: typed(NOTE_LIMIT, 'the note'),
};
const shape = {
  durationMinutes: z
    .number({ message: 'Choose how long it will take.' })
    .refine((value) => (DURATIONS as readonly number[]).includes(value), {
      message: 'Choose how long it will take.',
    }),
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
  },
  NOT_READ,
);
const detailsSchema = z.strictObject(details, NOT_READ);
const outsideSchema = z.strictObject(
  {
    pitchId: z.number().int().positive().max(2_147_483_647).optional(),
    companyName: typed(200, 'the company'),
    roleTitle: typed(300, 'the role'),
    startsAt: moment,
    ...shape,
  },
  NOT_READ,
);

function read<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? NOT_READ.message);
  }
  return parsed.data;
}

export function checkPlace(format: InterviewFormat, place: string): void {
  if (format === 'video' && place && !isPlainHttpsLink(place)) {
    throw errors.validation('Enter the video link in full, starting with https://');
  }
  if (format === 'onsite' && !place) throw errors.validation('Enter the address to come to.');
}

export function readProposal(input: unknown, now: Date) {
  const proposal = read(proposalSchema, input);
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

export const readDetails = (input: unknown) => read(detailsSchema, input);

export function readOutside(input: unknown, now: Date) {
  const outside = read(outsideSchema, input);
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
  read(typed(CHANGE_NOTE_LIMIT, 'your note'), input ?? '');
