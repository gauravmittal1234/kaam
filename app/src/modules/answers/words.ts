import { GRACE_DAYS, PEOPLE_NEEDED, WINDOW_DAYS, type AnswerRate } from './rates';

/** The rate as a fact, with its count and its dates. Never a mark, never a judgement. */

const people = (count: number) => (count === 1 ? '1 person' : `${count} people`);

export const daysText = (days: number) => (days === 1 ? '1 day' : `${days} days`);

export function answeredText({ answered, people: total }: AnswerRate): string {
  if (answered === 0)
    return total === 1 ? 'Did not answer 1 person' : `Answered none of ${people(total)}`;
  if (answered === total)
    return total === 1 ? 'Answered 1 person' : `Answered all ${people(total)}`;
  return `Answered ${answered} of ${people(total)}`;
}

/** "Answered 14 of 20 people, usually within 4 days" */
export const rateText = (rate: AnswerRate): string =>
  rate.usualDays === null
    ? answeredText(rate)
    : `${answeredText(rate)}, usually within ${daysText(rate.usualDays)}`;

const day = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

/** "Sent between 3 Aug 2026 and 10 Dec 2026" */
export function datesText({ from, to }: AnswerRate): string {
  const [first, last] = [day.format(from), day.format(to)];
  return first === last ? `Sent on ${first}` : `Sent between ${first} and ${last}`;
}

export const HOW_IT_IS_COUNTED: string[] = [
  `Pitches emailed through Rolish and applications made on Rolish in the last ${WINDOW_DAYS} days. Each has to be at least ${GRACE_DAYS} days old, answered or not.`,
  'Each person counts once, however many times they wrote. They were answered if any one of theirs was.',
  'An answer is a reply written by a person, a message or a stage change on Rolish, or an interview, an offer or a no. An automatic reply is not an answer.',
  `Left out: emails that bounced, anything the candidate withdrew or closed within ${GRACE_DAYS} days, and emails sent from a mailbox Rolish can no longer read.`,
  '“Usually” means more than half of the answers came within that time.',
  `Candidates see this only once it covers ${PEOPLE_NEEDED} different people.`,
];
