import { z } from 'zod';
import type { DocKind } from './schema';
import {
  containsQuote,
  documentUnits,
  joinParagraphs,
  paragraphsOf,
  removeSentences,
} from './text';
import type { EvidenceSource } from './types';

/**
 * A pitch to a company that has posted no job. What makes it different, in code and not left
 * to the AI: the email says that it answers no posting, no sentence says or implies that a job
 * exists, and "why now" is there only when the company's own page gives it with a date.
 */

/** Written by the program into every such email. True of each one, so it needs no source. */
export const NO_POSTING_LINE = 'I am writing with an idea, not in answer to a job post.';

export const NO_POSTING_BLOCKER = `The email must say that it does not answer a job post. Add this line back: “${NO_POSTING_LINE}”`;

const DENIES_POSTING =
  /\b(no|not|never|without|isn['’]t|haven['’]t|hasn['’]t)\b[^.?!\n]{0,60}\b(job (post|ad|opening)|posting|posted|advertised|opening|open (role|position)|vacancy|listed|listing)\b/i;

export const saysNoPosting = (body: string): boolean => DENIES_POSTING.test(body);

const JOB_CLAIMS: RegExp[] = [
  /\b(vacanc(y|ies)|openings?|open (role|position|job)s?|job (post|posting|ad|advert|description|listing|opening)s?)\b/i,
  /\byour (job|role|post|posting|listing|advert)\b/i,
  /\b(this|the|that) (role|position|vacancy)\b/i,
  /\b(you|company|team) (are|is) (now |currently )?(hiring|recruiting|looking for)\b|\byou['’]re (hiring|recruiting)\b/i,
  /\b(applying|application|apply|applied) (for|to)\b/i,
  // News without a date. A dated line has its own way in: `whyNow`.
  /\b(recent|recently|just (launched|raised|opened|announced|closed|started)|(this|last) (week|month|quarter)|these days|right now)\b/i,
];

/** Whether a sentence says that a job exists, or calls something news without saying when. */
export const claimsAJob = (sentence: string): boolean =>
  !saysNoPosting(sentence) && JOB_CLAIMS.some((pattern) => pattern.test(sentence));

export function withoutJobClaims(kind: DocKind, body: string): string {
  const bad = documentUnits(kind, { title: null, body }).filter(claimsAJob);
  return bad.length === 0 ? body : removeSentences(kind, body, bad);
}

export const whyNowSchema = z
  .object({ sentence: z.string(), sourceId: z.string(), quote: z.string() })
  .nullable();
export type WhyNow = z.infer<typeof whyNowSchema>;

/** Older than this is not "now". */
const WHY_NOW_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DATE = new RegExp(
  [
    '\\b(\\d{4})-(\\d{2})-(\\d{2})\\b',
    `\\b(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+)?${MONTH},?\\s+(\\d{4})\\b`,
    `\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,
  ].join('|'),
  'gi',
);

/** Dates with at least a month and a year, as printed. A month alone counts from its first day. */
export function datesIn(text: string): Date[] {
  const dates: Date[] = [];
  for (const m of text.matchAll(DATE)) {
    const [, isoYear, isoMonth, isoDay, dayA, monthA, yearA, monthB, dayB, yearB] = m;
    const name = (monthA ?? monthB)?.slice(0, 3).toLowerCase();
    const year = Number(isoYear ?? yearA ?? yearB);
    const month = isoMonth ? Number(isoMonth) - 1 : MONTHS.indexOf(name ?? '');
    const day = Number(isoDay ?? dayA ?? dayB ?? 1);
    if (month < 0 || month > 11 || day < 1 || day > 31) continue;
    dates.push(new Date(Date.UTC(year, month, day)));
  }
  return dates;
}

/**
 * The "why now" sentence, or null. It stays only when its quote is on one of the company's own
 * pages, the quote holds a date of the last half year, and the sentence says that date too.
 * The claims check then reads it like any other sentence.
 */
export function keepWhyNow(why: WhyNow, sources: EvidenceSource[], now: Date): string | null {
  if (!why) return null;
  const sentence = why.sentence.replace(/\s+/g, ' ').trim();
  const source = sources.find((item) => item.id === why.sourceId);
  if (!source || source.kind !== 'web_page' || !source.id.startsWith('page-')) return null;
  if (!sentence || !containsQuote(source.text, why.quote)) return null;
  const said = datesIn(sentence);
  const isNow = datesIn(why.quote).some((date) => {
    const age = now.getTime() - date.getTime();
    const isSaid = said.some(
      (other) =>
        other.getUTCFullYear() === date.getUTCFullYear() &&
        other.getUTCMonth() === date.getUTCMonth(),
    );
    return isSaid && age >= 0 && age <= WHY_NOW_DAYS * DAY_MS;
  });
  return isNow ? sentence : null;
}

/** The email body with "why now" as its first sentence, after the greeting. */
export function withWhyNow(body: string, sentence: string): string {
  const [greeting = '', first = '', ...rest] = paragraphsOf(body);
  return joinParagraphs([greeting, `${sentence} ${first}`.trim(), ...rest]);
}
