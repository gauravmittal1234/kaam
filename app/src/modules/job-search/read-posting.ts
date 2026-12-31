import { levelOf, roleFamilyOf } from '@/lib/title-kind';
import { commonSkillsIn, readYears } from '@/modules/matching';

/**
 * What fixed rules read in one posting: the kind of work and the level its title names, the years
 * it asks for and the common skills it names.
 * The text comes from outside. It is only ever searched for words.
 */

/** Raise it when a rule here changes: every posting is then read again. */
export const READING_RULES = 4;

export interface PostingReading {
  yearsMin: number | null;
  yearsMax: number | null;
  family: string | null;
  level: number;
  skills: string[];
}

/** The least years of experience a posting asks for, 0 for freshers. Null when it does not say. */
export const yearsAsked = (text: string, title = ''): number | null =>
  readYears({ title, descriptionText: text })?.min ?? null;

/** The American and the British spelling are one skill to whoever counts them. */
const ONE_SPELLING: Record<string, string> = { 'Financial modeling': 'Financial modelling' };

export function readPosting(title: string, text: string): PostingReading {
  const skills = commonSkillsIn(`${title}\n${text}`).map((skill) => ONE_SPELLING[skill] ?? skill);
  const years = readYears({ title, descriptionText: text });
  return {
    yearsMin: years?.min ?? null,
    yearsMax: years?.max ?? null,
    family: roleFamilyOf(title),
    level: levelOf(title),
    skills: [...new Set(skills)],
  };
}
