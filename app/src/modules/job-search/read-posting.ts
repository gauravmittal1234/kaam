import { commonSkillsIn, readYears } from '@/modules/matching';

/**
 * What fixed rules read in one posting: the years it asks for and the common skills it names.
 * The text comes from outside. It is only ever searched for words.
 */

/** Raise it when a rule here changes: every posting is then read again. */
export const READING_RULES = 2;

export interface PostingReading {
  yearsMin: number | null;
  skills: string[];
}

/** The least years of experience a posting asks for, 0 for freshers. Null when it does not say. */
export const yearsAsked = (text: string, title = ''): number | null =>
  readYears({ title, descriptionText: text })?.min ?? null;

/** The American and the British spelling are one skill to whoever counts them. */
const ONE_SPELLING: Record<string, string> = { 'Financial modeling': 'Financial modelling' };

export function readPosting(title: string, text: string): PostingReading {
  const skills = commonSkillsIn(`${title}\n${text}`).map((skill) => ONE_SPELLING[skill] ?? skill);
  return { yearsMin: yearsAsked(text, title), skills: [...new Set(skills)] };
}
