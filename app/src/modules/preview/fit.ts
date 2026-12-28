import { indiaCityOf, type MatchableRole } from '@/modules/roles';
import { LEVEL_NAMES, levelOf, roleFamilyOf, scoreRole } from '@/modules/matching';
import { ANYWHERE, KINDS, MAX_YEARS, REMOTE, type Kind } from './choices';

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
  minimumPayInr: number | null;
}

/** What is kept of an open role between visits: never its text. */
export type OpenRole = Omit<MatchableRole, 'descriptionText' | 'contentHash'> & {
  companyName: string;
  family: string | null;
  level: number;
  asks: YearsAsked | null;
};

export interface YearsAsked {
  min: number;
  max: number | null;
}

/** "5+ years of experience", "3 to 5 years' experience", "minimum 4 yrs". Null: not said plainly. */
export function yearsAsked(text: string): YearsAsked | null {
  const found =
    /(?<![\d.])(\d{1,2})\s*(?:\+|(?:-|–|to)\s*(\d{1,2})\s*\+?)?\s*(?:years?|yrs?)\b[^.\n]{0,60}?\bexperience\b/i.exec(
      text,
    );
  if (!found) return null;
  const min = Number(found[1]);
  const max = found[2] === undefined ? null : Number(found[2]);
  if (min > 25 || (max !== null && (max < min || max > MAX_YEARS))) return null;
  return { min, max };
}

/** The level someone with these years usually has. */
export const levelFor = (years: number): number =>
  years < 2 ? 1 : years < 5 ? 2 : years < 9 ? 3 : years < 14 ? 4 : 5;

const yearsText = (years: number) => (years === 1 ? '1 year' : `${years} years`);
const asksText = ({ min, max }: YearsAsked) =>
  max === null ? `${min}+ years` : `${min} to ${max} years`;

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
export interface PreviewReason {
  text: string;
  /** False: something the posting leaves open, not a point in its favour. */
  isFit: boolean;
}

/** The best few, each with why. Empty when nothing fits: nothing is stretched to fill the list. */
export function chooseRoles(roles: OpenRole[], answers: Answers, count = SHOWN): PreviewRole[] {
  const judged = roles.flatMap((role) => {
    const verdict = judge(role, answers);
    return verdict ? [{ role, ...verdict }] : [];
  });
  judged.sort(
    (a, b) =>
      b.points - a.points ||
      (b.role.postedAt?.getTime() ?? 0) - (a.role.postedAt?.getTime() ?? 0) ||
      b.role.id - a.role.id,
  );
  const perCompany = new Map<number, number>();
  const seen = new Set<string>();
  const chosen: PreviewRole[] = [];
  for (const { role, reasons } of judged) {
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
      reasons,
    });
    if (chosen.length === count) break;
  }
  return chosen;
}

/** Null when any of the answers rules it out. */
function judge(
  role: OpenRole,
  answers: Answers,
): { points: number; reasons: PreviewReason[] } | null {
  if (role.family !== answers.kind) return null;
  const reasons: PreviewReason[] = [];
  const fits = (text: string) => reasons.push({ text, isFit: true });
  const open = (text: string) => reasons.push({ text, isFit: false });
  fits(`${KINDS[answers.kind]} work, as you asked.`);
  let points = 0;

  const { years } = answers;
  if (role.asks) {
    const { min, max } = role.asks;
    if (years < min || (max !== null && years > max + 2)) return null;
    // Far more than a posting asks for is not a fit either, even where it names no upper end.
    if (max === null && years > min + 6) return null;
    fits(`Asks for ${asksText(role.asks)}. You have ${yearsText(years)}.`);
    points += 3;
  } else {
    const distance = Math.abs(role.level - levelFor(years));
    if (distance > 1 || (role.level === 0 && years > 0)) return null;
    const level = (LEVEL_NAMES[role.level] as string).toLowerCase();
    if (distance === 0) fits(`A ${level} role, usual for ${yearsText(years)}.`);
    else open(`A ${level} role. The posting does not say how many years it asks for.`);
    points += distance === 0 ? 2 : 0;
  }

  if (answers.place === REMOTE) {
    if (!role.isRemoteIndia) return null;
    fits('Remote within India.');
  } else if (answers.place === ANYWHERE) {
    if (!role.isInIndia && !role.isRemoteIndia) return null;
  } else {
    if (!role.indiaCities.includes(answers.place)) return null;
    fits(`In ${answers.place}.`);
  }

  if (answers.minimumPayInr !== null) {
    const verdict = payVerdict(role, answers.minimumPayInr);
    if (verdict === 'outside') return null;
    if (verdict === 'fit') {
      fits('The posted pay reaches your minimum.');
      points += 2;
    } else {
      open(
        role.pay ? 'We could not compare the pay with your minimum.' : 'The posting gives no pay.',
      );
    }
  } else if (role.pay) points += 1;
  return { points, reasons };
}

/** The same comparison the matches make, by the same rules. */
function payVerdict(role: OpenRole, minimumPayInr: number) {
  return scoreRole({
    profile: { skills: [] },
    preferences: {
      roleTitles: [],
      locations: [],
      isOpenToRemote: true,
      industries: [],
      fundingStages: [],
      companySizes: [],
      engagements: [],
      noticePeriodDays: null,
      isSaved: true,
    },
    minimumPayInr,
    role: { ...role, descriptionText: '', contentHash: '' },
    company: { industry: null, fundingStage: null, sizeBand: null },
  }).reasons.find((reason) => reason.dimension === 'pay')?.kind;
}

/** An open role without its text. */
export function keep(role: MatchableRole, companyName: string): OpenRole {
  const { descriptionText, contentHash: _hash, ...rest } = role;
  return {
    ...rest,
    companyName,
    family: roleFamilyOf(role.title),
    level: levelOf(role.title),
    asks: yearsAsked(descriptionText),
  };
}

export const isPlace = (value: string): boolean =>
  value === REMOTE || value === ANYWHERE || indiaCityOf(value) === value;
