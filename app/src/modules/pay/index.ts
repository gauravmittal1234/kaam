/**
 * Pay research for a candidate: what a posting says, what comparable open postings say,
 * and figures the candidate found. Never an estimate. Other modules import from here only.
 */
import { z } from 'zod';
import { getDb } from '@/lib/db';
import { workKindOf } from '@/lib/engagement';
import { errors } from '@/lib/errors';
import { payProblem } from '@/lib/pay-figures';
import { LEVEL_NAMES, levelOf, roleFamilyOf } from '@/modules/matching';
import { getRole } from '@/modules/roles';
import { getPorts } from '@/ports/registry';
import {
  countPayNotes,
  deletePayNote,
  insertPayNote,
  loadPaidPostings,
  loadPayNotes,
  lockPayNotes,
  type PaidPosting,
} from './queries';
import {
  MAX_AGE_DAYS,
  MAX_RUPEES,
  MIN_COMPANIES,
  MIN_POSTINGS,
  PAY_NOTES_PER_ROLE,
  PAY_PERIODS,
  type PayRange,
  type PayView,
} from './types';

export { MIN_COMPANIES, MIN_POSTINGS } from './types';
export type { ComparablePosting, NoRange, PayNote, PayRange, PayView } from './types';

/** Longest list of postings handed to a screen. The range still rests on all of them. */
const POSTINGS_SHOWN = 30;

const DAY_MS = 86_400_000;

/** A title as its words alone, so that "PM - Growth" and "PM, growth" are one. */
const wordsOf = (title: string) =>
  title
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(' ');

/**
 * One posting per company, title and place, whichever board it came from: the newest. The
 * role's own company posting the same title again says nothing the role does not.
 */
function onePerJob(
  postings: PaidPosting[],
  role: { companyId: number; title: string },
  isRemote: boolean,
) {
  const kept: PaidPosting[] = [];
  for (const posting of postings) {
    const words = wordsOf(posting.title);
    const isOwn = posting.companyId === role.companyId && words === wordsOf(role.title);
    const isRepeat = kept.some(
      (other) =>
        other.companyId === posting.companyId &&
        wordsOf(other.title) === words &&
        (isRemote ||
          other.cities.length === 0 ||
          posting.cities.length === 0 ||
          other.cities.some((city) => posting.cities.includes(city))),
    );
    if (!isOwn && !isRepeat) kept.push(posting);
  }
  return kept;
}

const list = (words: string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

function toRange(postings: PaidPosting[], period: PayRange['period']): PayRange {
  // Months become a year only for a salary. A contract's rate is compared as it stands.
  const yearly = (amount: number, posting: PaidPosting) =>
    period === 'year' && posting.payInterval === 'month' ? amount * 12 : amount;
  const figures = postings.flatMap((posting) =>
    [posting.payMin, posting.payMax]
      .filter((amount) => amount !== null)
      .map((amount) => yearly(amount, posting)),
  );
  const shown = postings.map((posting) => ({
    roleId: posting.id,
    title: posting.title,
    companyName: posting.companyName,
    places: posting.places,
    pay: {
      min: posting.payMin,
      max: posting.payMax,
      currency: 'INR',
      interval: posting.payInterval,
    },
    datedAt: posting.postedAt ?? posting.firstSeenAt,
    isDateFirstSeen: posting.postedAt === null,
    url: posting.applyUrl,
  }));
  const dates = shown.map((posting) => posting.datedAt.getTime());
  return {
    lowInr: Math.min(...figures),
    highInr: Math.max(...figures),
    period,
    postingCount: postings.length,
    companyCount: new Set(postings.map((posting) => posting.companyId)).size,
    oldest: new Date(Math.min(...dates)),
    newest: new Date(Math.max(...dates)),
    postings: shown.slice(0, POSTINGS_SHOWN),
    hasMonthly: period === 'year' && postings.some((posting) => posting.payInterval === 'month'),
  };
}

/**
 * The pay view for one role, for one candidate. Null when there is no such role.
 *
 * Comparable: open, states pay in rupees by the year or month, the same kind of work and
 * level by its title, and in one of the same cities (or both remote in India). Under
 * MIN_POSTINGS postings or MIN_COMPANIES companies there is no range at all. A job counts
 * once however often it is posted, and not when it is older than MAX_AGE_DAYS.
 *
 * A contract is compared only with contracts paid over the same period, never with a
 * salary; the fee for one project is not compared with anything.
 */
export async function getPayView(
  userId: number,
  roleId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<PayView | null> {
  const role = await getRole(roleId, userId);
  if (!role) return null;
  const kind = workKindOf({ ...role, payInterval: role.pay?.interval ?? null });
  const view: PayView = {
    roleId,
    posted: role.pay,
    workKind: kind,
    basis: null,
    range: null,
    noRange: { reason: 'unclear' },
    licensed: null,
    notes: await loadPayNotes(userId, roleId),
  };
  if (kind === 'project') return { ...view, noRange: { reason: 'project' } };
  const family = roleFamilyOf(role.title);
  const cities = [
    ...new Set(role.locations.flatMap((place) => (place.indiaCity ? [place.indiaCity] : []))),
  ];
  if (!family || (cities.length === 0 && role.indiaFit !== 'remote_india')) return view;
  if (kind !== 'contract' && kind !== 'full_time') return view;
  const isContract = kind === 'contract';

  const level = levelOf(role.title);
  const isRemote = cities.length === 0;
  const since = new Date(now.getTime() - MAX_AGE_DAYS * DAY_MS);
  const alike = (await loadPaidPostings({ exceptRoleId: roleId, cities, since })).filter(
    (posting) =>
      workKindOf(posting) === kind &&
      roleFamilyOf(posting.title) === family &&
      levelOf(posting.title) === level,
  );
  const contractsBy = (period: 'month' | 'day') =>
    onePerJob(
      alike.filter((posting) => posting.payInterval === period),
      role,
      isRemote,
    );
  const paidBy = role.pay?.interval;
  const period: PayRange['period'] = !isContract
    ? 'year'
    : paidBy === 'month' || paidBy === 'day'
      ? paidBy
      : // The posting gives no rate: the period more of the others use.
        contractsBy('day').length > contractsBy('month').length
        ? 'day'
        : 'month';
  view.basis = `${LEVEL_NAMES[level]} ${family} ${
    period === 'year' ? 'roles' : `contracts paid by the ${period}`
  } ${cities.length ? `in ${list(cities)}` : 'that are remote in India'}`;
  const comparable =
    period === 'year'
      ? onePerJob(
          alike.filter(
            (posting) => posting.payInterval === 'year' || posting.payInterval === 'month',
          ),
          role,
          isRemote,
        )
      : contractsBy(period);
  const companies = new Set(comparable.map((posting) => posting.companyId)).size;
  if (comparable.length >= MIN_POSTINGS && companies >= MIN_COMPANIES) {
    view.range = toRange(comparable, period);
    view.noRange = null;
  } else {
    view.noRange = { reason: 'too_few', found: comparable.length, companies };
  }
  // The port speaks of yearly pay only.
  if (period === 'year')
    view.licensed = await getPorts().payData.findRange({ family, level, cities });
  return view;
}

const rupees = z
  .number({ message: 'Enter pay in whole rupees.' })
  .int('Enter pay in whole rupees.')
  .positive('Enter pay in whole rupees, more than zero.')
  .max(MAX_RUPEES, 'That figure is too large.');

const noteSchema = z
  .strictObject(
    {
      lowInr: rupees,
      highInr: rupees,
      period: z.enum(PAY_PERIODS, { message: 'Choose the period the pay covers.' }),
      source: z
        .string({ message: 'Say where you found it.' })
        .trim()
        .min(1, 'Say where you found it.')
        .max(200, 'Keep where you found it under 200 characters.'),
    },
    { message: 'Check the figures and try again.' },
  )
  .refine((note) => note.lowInr <= note.highInr, {
    message: 'The range starts higher than it ends.',
  })
  .superRefine((note, context) => {
    const wrong = payProblem(note.period, note.lowInr) ?? payProblem(note.period, note.highInr);
    if (wrong) context.addIssue({ code: 'custom', message: wrong });
  });

/** Keep a figure the candidate found. Only they ever see it. */
export async function addPayNote(
  userId: number,
  roleId: number,
  input: unknown,
): Promise<{ noteId: number }> {
  const note = noteSchema.safeParse(input);
  if (!note.success) {
    throw errors.validation(note.error.issues[0]?.message ?? 'Check the figures and try again.');
  }
  if (!(await getRole(roleId, userId))) throw errors.notFound('That role was not found.');
  const { lowInr, highInr, period, source } = note.data;
  const noteId = await getDb().transaction(async (tx) => {
    await lockPayNotes(tx, userId);
    if ((await countPayNotes(tx, userId, roleId)) >= PAY_NOTES_PER_ROLE) {
      throw errors.conflict(
        `You can keep ${PAY_NOTES_PER_ROLE} figures for one role. Remove one first.`,
      );
    }
    return insertPayNote(tx, {
      userId,
      roleId,
      amountMin: lowInr,
      amountMax: highInr,
      period,
      source,
    });
  });
  return { noteId };
}

export async function removePayNote(userId: number, noteId: number): Promise<void> {
  if (!(await deletePayNote(userId, noteId))) throw errors.notFound('That figure was not found.');
}
