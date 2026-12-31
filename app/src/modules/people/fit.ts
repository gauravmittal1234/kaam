import { ENGAGEMENT_LABEL, type Engagement, type WorkMode } from '@/lib/engagement';
import { LEVEL_NAMES, levelOf, namesSkillUnkept, roleFamilyOf } from '@/modules/matching';
import { knownPlaceOf } from '@/modules/roles/known-place';
import { familyName } from './card';
import type { Fit, FitLine, PersonCard } from './types';

/**
 * How a person's confirmed facts stand beside what a role asks for. It is a comparison and no
 * verdict: every line can be read, none is added up into a mark, and what is missing is said.
 */

export interface AskingRole {
  title: string;
  workMode: WorkMode;
  /** Every place it can be done in, as written. */
  places: string[];
  skills: string[];
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  engagement: Engagement | null;
}

const listed = (words: string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
const years = (count: number) => `${count} ${count === 1 ? 'year' : 'years'}`;

export function fitOf(card: PersonCard, role: AskingRole): Fit {
  const lines: FitLine[] = [];
  const add = (topic: FitLine['topic'], answer: FitLine['answer'], text: string) =>
    lines.push({ topic, answer, text });

  const wanted = roleFamilyOf(role.title);
  const wantedName = familyName(wanted);
  if (wanted && wantedName) {
    if (card.family === wanted) add('work', 'yes', `Works in ${wantedName} now`);
    else if (card.families.includes(wanted)) add('work', 'yes', `Has worked in ${wantedName}`);
    else add('work', 'no', `No job in ${wantedName} on the profile`);
  }

  const skills = role.skills.map((name) => ({
    name,
    has: card.skills.some(
      (skill) =>
        skill.toLowerCase() === name.toLowerCase() ||
        namesSkillUnkept(skill, name) ||
        namesSkillUnkept(name, skill),
    ),
  }));
  if (skills.length > 0) {
    const has = skills.filter((skill) => skill.has);
    add(
      'skills',
      has.length > 0 ? 'yes' : 'no',
      has.length === 0
        ? 'None of the skills you ask for are on the profile'
        : has.length === skills.length
          ? skills.length === 1
            ? `Has the skill you ask for: ${has[0]?.name}`
            : `Has all ${skills.length} skills you ask for`
          : `Has ${has.length} of the ${skills.length} skills you ask for: ${listed(has.map(({ name }) => name))}`,
    );
  }

  const { experienceMinYears: from, experienceMaxYears: to } = role;
  if (from !== null || to !== null) {
    const asked =
      from !== null && to !== null
        ? `${from} to ${to}`
        : from !== null
          ? `${from} or more`
          : `up to ${to}`;
    if (card.years === null) add('years', 'unknown', 'Years are not known: a job has no dates');
    else {
      const isIn = card.years >= (from ?? 0) && card.years <= (to ?? Infinity);
      add('years', isIn ? 'yes' : 'no', `${years(card.years)} of work. You ask for ${asked}`);
    }
  }

  if (card.level !== null) {
    const asked = levelOf(role.title);
    const name = LEVEL_NAMES[card.level] as string;
    const gap = card.level - asked;
    add(
      'level',
      Math.abs(gap) <= 1 ? 'yes' : 'no',
      gap === 0
        ? `${name} level, like this role`
        : `${name} level. This role is ${(LEVEL_NAMES[asked] as string).toLowerCase()}`,
    );
  }

  const cities = [...new Set(role.places.flatMap((place) => knownPlaceOf(place) ?? []))];
  if (role.workMode === 'remote') {
    add(
      'place',
      card.isOpenToRemote ? 'yes' : 'unknown',
      card.isOpenToRemote ? 'Open to remote work' : 'Has not said they want remote work',
    );
  } else if (cities.length > 0) {
    const wanted = cities.find((city) => card.places.includes(city));
    if (card.city && cities.includes(card.city)) add('place', 'yes', `Lives in ${card.city}`);
    else if (wanted) add('place', 'yes', `Would work in ${wanted}`);
    else if (card.city) {
      add('place', 'no', `Lives in ${card.city}. This role is in ${listed(cities)}`);
    } else add('place', 'unknown', 'Has not said where');
  }

  if (role.engagement && card.engagements.length > 0) {
    const kind = ENGAGEMENT_LABEL[role.engagement].toLowerCase();
    const isOpen = card.engagements.includes(role.engagement);
    add('kind', isOpen ? 'yes' : 'no', isOpen ? `Open to ${kind} work` : `Not looking for ${kind}`);
  }
  return { lines, skills };
}

/** Somebody who shares neither the kind of work nor one skill is no answer to the search. */
export const isRelated = ({ lines, skills }: Fit) =>
  lines.some(({ topic, answer }) => topic === 'work' && answer === 'yes') ||
  skills.some(({ has }) => has);

/** How many things the role asks for that the profile could show at all. */
export const askedCount = ({ lines, skills }: Fit) =>
  lines.filter(({ topic }) => topic !== 'skills').length + skills.length;

/** The order on the screen, and it is said there: most of what the role asks for comes first. */
export const metCount = ({ lines, skills }: Fit) =>
  lines.filter(({ topic, answer }) => topic !== 'skills' && answer === 'yes').length +
  skills.filter(({ has }) => has).length;
