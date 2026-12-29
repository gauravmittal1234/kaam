import { commonSkillsIn } from '@/modules/matching';

/**
 * What fixed rules read in one posting: the years it asks for and the common skills it names.
 * The text comes from outside. It is only ever searched for words.
 */

/** Raise it when a rule here changes: every posting is then read again. */
export const READING_RULES = 1;

export interface PostingReading {
  yearsMin: number | null;
  skills: string[];
}

const YEARS =
  /(?<!\d)(\d{1,2})\s*(?:\+|plus\b)?\s*(?:(?:-|–|—|to)\s*(\d{1,2})\s*\+?)?\s*(?:years?|yrs?)\b/gi;
/** Said close by, or it is the age of the company. */
const ABOUT_THE_PERSON =
  /\b(?:experience|experienced|hands-on|working (?:in|with|on)|track record)\b/i;
const NEAR = 70;
/** Nobody asks for more; a larger number is something else. */
const MOST_YEARS = 25;

/** The least years of experience a posting asks for. Null when it does not say. */
export function yearsAsked(text: string): number | null {
  for (const match of text.matchAll(YEARS)) {
    const years = Number(match[1]);
    if (years > MOST_YEARS) continue;
    const end = match.index + match[0].length;
    // The same line only: the next bullet is about something else.
    const before = text
      .slice(Math.max(0, match.index - NEAR), match.index)
      .split('\n')
      .at(-1);
    const after = text.slice(end, end + NEAR).split('\n')[0];
    if (/^\s*(?:ago|old)\b/i.test(after ?? '')) continue;
    if (ABOUT_THE_PERSON.test(`${before} ${after}`)) return years;
  }
  return null;
}

/** The American and the British spelling are one skill to whoever counts them. */
const ONE_SPELLING: Record<string, string> = { 'Financial modeling': 'Financial modelling' };

export function readPosting(title: string, text: string): PostingReading {
  const skills = commonSkillsIn(`${title}\n${text}`).map((skill) => ONE_SPELLING[skill] ?? skill);
  return { yearsMin: yearsAsked(text), skills: [...new Set(skills)] };
}
