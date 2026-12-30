import { indiaCityOf, type MatchableRole } from '@/modules/roles';
import {
  isForFreshers,
  LEVEL_NAMES,
  levelFor,
  levelOf,
  postedPayVerdict,
  readYears,
  roleFamilyOf,
  type YearsAsked,
} from '@/modules/matching';
import type { CatalogueJob } from '@/modules/job-search';
import { ANYWHERE, KINDS, REMOTE, type Kind } from './choices';

/**
 * Which open roles to show someone who has no account, from four answers and fixed rules. No AI,
 * nothing stored. The posting's text is only searched for the years of experience it asks for.
 */

export const SHOWN = 5;
const PER_COMPANY = 2;

export interface Answers {
  kind: Kind;
  years: number;
  /** A city from the fixed list, REMOTE or ANYWHERE. */
  place: string;
  /** Typed by a visitor with no account, for this one search. Never stored. */
  lowestPayInr: number | null;
}

/** What is kept of an open role between visits: never its text. */
export type OpenRole = Omit<MatchableRole, 'descriptionText' | 'contentHash'> & {
  companyName: string;
  family: string | null;
  level: number;
  asks: YearsAsked | null;
};

const yearsText = (years: number) => (years === 1 ? '1 year' : `${years} years`);
const asksText = ({ min, max }: YearsAsked) =>
  isForFreshers({ min, max })
    ? 'Open to freshers'
    : max === null
      ? `Asks for ${min}+ years`
      : max === min
        ? `Asks for ${yearsText(min)}`
        : `Asks for ${min} to ${yearsText(max)}`;

export interface PreviewRole {
  roleId: number;
  companyId: number;
  title: string;
  companyName: string;
  cities: string[];
  isRemote: boolean;
  pay: OpenRole['pay'];
  reasons: PreviewReason[];
}
export type Miss = 'years' | 'place' | 'pay';

export interface PreviewReason {
  text: string;
  /** False: something the posting leaves open, not a point in its favour. */
  isFit: boolean;
  /** The answer the job differs from. Only among the nearest. */
  miss?: Miss;
}

/** The best few, each with why. Empty when nothing fits: nothing is stretched to fill the list. */
export function chooseRoles(roles: OpenRole[], answers: Answers, count = SHOWN): PreviewRole[] {
  return pick(roles, answers, count, (verdict) => verdict.misses.length === 0);
}

/**
 * For a search that nothing fits: real jobs of the same kind that differ in one or two of the
 * answers and not by far, each saying first what is different.
 */
export function nearRoles(roles: OpenRole[], answers: Answers, count = SHOWN): PreviewRole[] {
  return pick(
    roles,
    answers,
    count,
    ({ misses, isFar }) => !isFar && misses.length > 0 && misses.length <= 2,
  );
}

function pick(
  roles: OpenRole[],
  answers: Answers,
  count: number,
  isWanted: (verdict: Verdict) => boolean,
): PreviewRole[] {
  const judged = roles.flatMap((role) => {
    const verdict = judge(role, answers);
    return verdict && isWanted(verdict) ? [{ role, ...verdict }] : [];
  });
  judged.sort(
    (a, b) =>
      a.distance - b.distance ||
      b.points - a.points ||
      (b.role.postedAt?.getTime() ?? 0) - (a.role.postedAt?.getTime() ?? 0) ||
      b.role.id - a.role.id,
  );
  const perCompany = new Map<number, number>();
  const seen = new Set<string>();
  const chosen: PreviewRole[] = [];
  for (const { role, reasons, misses } of judged) {
    const taken = perCompany.get(role.companyId) ?? 0;
    const key = `${role.companyId}:${role.title.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    if (taken >= PER_COMPANY || seen.has(key)) continue;
    perCompany.set(role.companyId, taken + 1);
    seen.add(key);
    chosen.push({
      roleId: role.id,
      companyId: role.companyId,
      title: role.title,
      companyName: role.companyName,
      cities: role.indiaCities,
      isRemote: role.isRemoteIndia,
      pay: role.pay,
      reasons: [...misses.map(({ miss, text }) => ({ text, isFit: false, miss })), ...reasons],
    });
    if (chosen.length === count) break;
  }
  return chosen;
}

interface Verdict {
  points: number;
  reasons: PreviewReason[];
  /** What differs from the answers. None: it fits. */
  misses: { miss: Miss; text: string }[];
  /** How much it differs, for the order of the nearest. */
  distance: number;
  /** Too different in one answer to be offered at all. */
  isFar: boolean;
}

const listText = (words: string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

/** Null: another kind of work, or not a job in India. */
function judge(role: OpenRole, answers: Answers): Verdict | null {
  if (role.family !== answers.kind) return null;
  if (!role.isInIndia && !role.isRemoteIndia && role.indiaCities.length === 0) return null;
  const reasons: PreviewReason[] = [];
  const misses: { miss: Miss; text: string }[] = [];
  const fits = (text: string) => reasons.push({ text, isFit: true });
  const open = (text: string) => reasons.push({ text, isFit: false });
  let distance = 0;
  const differs = (miss: Miss, text: string, by: number) => {
    misses.push({ miss, text });
    distance += by;
  };
  fits(`${KINDS[answers.kind]} work, as you asked.`);
  let points = 0;
  let isFar = false;

  const { years } = answers;
  if (role.asks) {
    const { min, max } = role.asks;
    // Far more than a posting asks for is not a fit either, even where it names no upper end.
    const top = max === null ? min + 6 : max + 2;
    const text = `${asksText(role.asks)}. You have ${yearsText(years)}.`;
    if (years < min || years > top) {
      differs('years', text, 2);
      isFar = years < min - 3 || years > top + 3;
    } else {
      fits(text);
      points += 3;
    }
  } else {
    const usual = levelFor(years);
    const steps = Math.abs(role.level - usual);
    const level = (LEVEL_NAMES[role.level] as string).toLowerCase();
    if (steps > 1 || (role.level === 0 && years > 0)) {
      const side = role.level > usual ? 'more' : 'fewer';
      differs('years', `A ${level} role, usual for ${side} than ${yearsText(years)}.`, 2);
      isFar = steps > 2 || role.level === 0;
    } else if (steps === 0) {
      fits(`A ${level} role, usual for ${yearsText(years)}.`);
      points += 2;
    } else open(`A ${level} role. The posting does not say how many years it asks for.`);
  }

  const cities = listText(role.indiaCities.slice(0, 3)) || 'India';
  if (answers.place === REMOTE) {
    if (role.isRemoteIndia) fits('Remote within India.');
    else differs('place', `In ${cities}, not remote.`, 2);
  } else if (answers.place !== ANYWHERE) {
    if (role.indiaCities.includes(answers.place)) fits(`In ${answers.place}.`);
    else if (role.isRemoteIndia)
      differs('place', `Remote within India, so it can be done from ${answers.place}.`, 1);
    else differs('place', `In ${cities}, not ${answers.place}.`, 2);
  }

  if (answers.lowestPayInr !== null) {
    const verdict = postedPayVerdict(
      { ...role, descriptionText: '', contentHash: '' },
      answers.lowestPayInr,
    );
    if (verdict === 'outside') differs('pay', 'The posted pay is below your minimum.', 2);
    else if (verdict === 'fit') {
      fits('The posted pay reaches your minimum.');
      points += 2;
    } else {
      open(
        role.pay ? 'We could not compare the pay with your minimum.' : 'The posting gives no pay.',
      );
    }
  } else if (role.pay) points += 1;
  return { points, reasons, misses, distance, isFar };
}

/** An open job as the list of all jobs has it. */
export function fromList(job: CatalogueJob): OpenRole {
  return {
    id: job.id,
    companyId: job.companyId,
    companyName: job.companyName,
    title: job.title,
    department: job.department,
    employmentType: job.employmentType,
    engagement: job.engagement,
    contractMonths: job.contractMonths,
    postedAt: job.postedAt === null ? null : new Date(job.postedAt),
    pay: job.pay as OpenRole['pay'],
    indiaCities: job.cities,
    isInIndia: job.isInIndia,
    isRemoteIndia: job.remote === 'india',
    isRemoteUnclear: job.remote === 'unclear',
    family: job.family,
    level: job.level,
    asks: job.yearsMin === null ? null : { min: job.yearsMin, max: job.yearsMax },
  };
}

/** One whose text nobody has read yet: read here, and left out of what is kept. */
export function keep(role: MatchableRole, companyName: string): OpenRole {
  const { descriptionText: _text, contentHash: _hash, ...rest } = role;
  return {
    ...rest,
    companyName,
    family: roleFamilyOf(role.title),
    level: levelOf(role.title),
    asks: readYears(role),
  };
}

export const isPlace = (value: string): boolean =>
  value === REMOTE || value === ANYWHERE || indiaCityOf(value) === value;
