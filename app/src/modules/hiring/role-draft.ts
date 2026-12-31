import {
  ENGAGEMENTS,
  PAY_PERIODS_FOR,
  WORK_MODES,
  type Engagement,
  type PostedPayPeriod,
} from '@/lib/engagement';
import { HOME_CURRENCY, isCurrency } from '@/lib/currencies';
import { isInLakh, payProblem } from '@/lib/pay-figures';
import { lakhOf } from '@/lib/rupees';
import { currencyAt, MAX_ROLE_PLACES, readRolePlace } from '@/modules/roles/role-place';
import { MAX_QUESTIONS, QUESTION_KINDS, type QuestionInput } from './question-rules';
import { APPLY_METHODS, type ApplyMethod, type WorkMode } from './constants';
import type { CompanyRoleDetail } from './roles';
import { checkRole, type RolePlace } from './role-check';
import { DESCRIPTION_LIMIT } from './types';

/** The role form as it is typed: from nothing, from a role, or from what this browser kept. */

export interface RoleFormValues {
  title: string;
  workMode: WorkMode;
  location: string;
  /** The other places it can be done in. */
  morePlaces?: string[];
  description: string;
  skills: string[];
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  engagement: Engagement;
  contractMonths: number | null;
  payPeriod: PostedPayPeriod;
  /** Not said: rupees. */
  payCurrency?: string;
  /** In whole units of that currency. The names are from when there were only rupees. */
  payMinInr: number | null;
  payMaxInr: number | null;
  applyMethod: ApplyMethod;
  applyLink: string | null;
  /** "Let Google list this job". Not said: ticked, and the form shows it. */
  mayBeListed?: boolean;
  /** Always said: a form that opens without them would delete them when it is saved. */
  questions: QuestionInput[];
}

const textOf = (value: number | null | undefined) => (value == null ? '' : String(value));

/** Everything as it is typed, so that nothing is lost when the server says no. */
export function startFrom(initial: RoleFormValues | undefined) {
  const payCurrency = initial?.payCurrency ?? HOME_CURRENCY;
  const inLakh = !initial || isInLakh(initial.payPeriod, payCurrency);
  const pay = [initial?.payMinInr ?? null, initial?.payMaxInr ?? null] as const;
  return {
    title: initial?.title ?? '',
    engagement: initial?.engagement ?? ('full_time' as Engagement),
    workMode: initial?.workMode ?? ('onsite' as WorkMode),
    contractMonths: textOf(initial?.contractMonths),
    location: initial?.location ?? '',
    morePlaces: initial?.morePlaces ?? [],
    description: initial?.description ?? '',
    skills: initial?.skills ?? [],
    yearsFrom: textOf(initial?.experienceMinYears),
    yearsTo: textOf(initial?.experienceMaxYears),
    payPeriod: initial?.payPeriod ?? ('year' as PostedPayPeriod),
    payCurrency,
    /** Until somebody chooses one, the currency is that of the place. */
    isCurrencyChosen: initial !== undefined,
    // Lakh and rupees are kept apart: a figure typed as one is never read as the other.
    lakhFrom: inLakh && pay[0] !== null ? lakhOf(pay[0]) : '',
    lakhTo: inLakh && pay[1] !== null ? lakhOf(pay[1]) : '',
    rupeesFrom: inLakh ? '' : textOf(pay[0]),
    rupeesTo: inLakh ? '' : textOf(pay[1]),
    applyMethod: initial?.applyMethod ?? ('kaam' as ApplyMethod),
    applyLink: initial?.applyLink ?? '',
    mayBeListed: initial?.mayBeListed ?? true,
    // Only what is typed about each: the number it has in the database is not the form's.
    questions: (initial?.questions ?? []).map(
      ({ kind, prompt, options, isRequired }): QuestionInput => ({
        kind,
        prompt,
        options,
        isRequired,
      }),
    ),
  };
}
export type TypedRole = ReturnType<typeof startFrom>;

const isQuestion = (value: unknown): value is QuestionInput => {
  if (typeof value !== 'object' || value === null) return false;
  const { kind, prompt, options, isRequired } = value as Record<string, unknown>;
  return (
    (QUESTION_KINDS as readonly unknown[]).includes(kind) &&
    typeof prompt === 'string' &&
    typeof isRequired === 'boolean' &&
    Array.isArray(options) &&
    options.every((option) => typeof option === 'string')
  );
};

/** What was kept in the browser, if it still is a role form. Anything else is left. */
export function readTypedRole(value: unknown): TypedRole | null {
  if (typeof value !== 'object' || value === null) return null;
  // A draft from before a role could ask anything, be listed, be in several places or be paid in
  // another currency is still a draft.
  const kept: Record<string, unknown> = {
    questions: [],
    mayBeListed: true,
    morePlaces: [],
    payCurrency: HOME_CURRENCY,
    isCurrencyChosen: false,
    ...value,
  };
  const { questions } = kept;
  if (!Array.isArray(questions) || questions.length > MAX_QUESTIONS || !questions.every(isQuestion))
    return null;
  const { questions: _none, ...blank } = startFrom(undefined);
  for (const [key, example] of Object.entries(blank)) {
    const isSame = Array.isArray(example)
      ? Array.isArray(kept[key]) && kept[key].every((item) => typeof item === 'string')
      : typeof kept[key] === typeof example;
    if (!isSame) return null;
  }
  const typed = kept as unknown as TypedRole;
  const isKnown =
    ENGAGEMENTS.includes(typed.engagement) &&
    WORK_MODES.includes(typed.workMode) &&
    APPLY_METHODS.includes(typed.applyMethod) &&
    isCurrency(typed.payCurrency) &&
    typed.morePlaces.length < MAX_ROLE_PLACES &&
    PAY_PERIODS_FOR[typed.engagement].includes(typed.payPeriod);
  return isKnown ? typed : null;
}

/** Each new role is one draft, and so is each one begun from the job board. */
export const roleDraftName = (fromRoleId?: number) =>
  fromRoleId ? `role-from-${fromRoleId}` : 'role';
export const isRoleDraft = (name: string) => /^role(-from-\d+)?$/.test(name);
/** Where a draft with this name is gone on with. */
export const roleDraftHref = (name: string) =>
  `/hiring/roles/new${name === 'role' ? '' : `?from=${name.slice('role-from-'.length)}`}`;

/**
 * What is wrong in a draft that comes back: only what was typed. A gap nobody has come to yet is
 * not a mistake, and neither is a description that has only begun.
 */
export function wrongAsTyped(typed: TypedRole): RolePlace[] {
  const inYears = isInLakh(typed.payPeriod, typed.payCurrency);
  const payFrom = inYears ? typed.lakhFrom : typed.rupeesFrom;
  const payTo = inYears ? typed.lakhTo : typed.rupeesTo;
  const words = { ...typed, payFrom, payTo };
  return (Object.keys(checkRole(words)) as RolePlace[]).filter(
    (place) => place !== 'description' && place !== 'title' && words[place].length > 0,
  );
}

/** A role as it was posted here, back in its form. */
export function valuesFromPosted(
  role: CompanyRoleDetail,
  posted: NonNullable<CompanyRoleDetail['posted']>,
): RoleFormValues {
  // A role posted before this was asked: full time by the year, as the form then said.
  const engagement = role.engagement ?? 'full_time';
  return {
    title: role.title,
    workMode: posted.workMode,
    location: posted.location,
    morePlaces: role.places.filter((place) => place !== posted.location),
    description: posted.description,
    skills: posted.skills,
    experienceMinYears: posted.experienceMinYears,
    experienceMaxYears: posted.experienceMaxYears,
    engagement,
    contractMonths: role.contractMonths,
    payPeriod: (role.pay?.interval ?? PAY_PERIODS_FOR[engagement][0]) as PostedPayPeriod,
    payCurrency: role.pay?.currency,
    payMinInr: role.pay?.min ?? null,
    payMaxInr: role.pay?.max ?? null,
    applyMethod: posted.applyMethod,
    applyLink: posted.applyLink,
    mayBeListed: posted.mayBeListed,
    questions: posted.questions,
  };
}

/**
 * Changes to a posted role, kept under what it says now: once somebody has saved it, what was
 * begun from the older words is not put over them.
 */
export function editDraftName(roleId: number, saved: RoleFormValues): string {
  let hash = 7;
  for (const char of JSON.stringify(saved))
    hash = (hash * 31 + char.codePointAt(0)!) % 4_294_967_291;
  return `edit-role-${roleId}-${hash.toString(36)}`;
}

/**
 * A role read from the company's own job board, as a start for posting it here. Only what the
 * board says: pay for another time is left out, not converted.
 */
export function valuesFromListed(
  role: Pick<
    CompanyRoleDetail,
    'title' | 'places' | 'descriptionText' | 'engagement' | 'contractMonths' | 'pay'
  >,
): RoleFormValues {
  const engagement = role.engagement ?? 'full_time';
  const periods: readonly string[] = PAY_PERIODS_FOR[engagement];
  const { pay } = role;
  const isSame = pay !== null && isCurrency(pay.currency) && periods.includes(pay.interval);
  const period = (isSame ? pay.interval : periods[0]) as PostedPayPeriod;
  const [first = '', ...others] = [
    ...new Set(role.places.map((place) => readRolePlace(place)?.name ?? place.slice(0, 200))),
  ];
  const payCurrency = isSame ? pay.currency : currencyAt(first);
  const figure = (amount: number | null | undefined) =>
    isSame && amount && !payProblem(period, amount, payCurrency) ? amount : null;
  const words = `${role.title} ${role.places.join(' ')}`;
  return {
    title: role.title.slice(0, 200),
    workMode: /\bhybrid\b/i.test(words)
      ? 'hybrid'
      : /\bremote\b/i.test(words)
        ? 'remote'
        : 'onsite',
    location: first,
    morePlaces: others.slice(0, MAX_ROLE_PLACES - 1),
    description: role.descriptionText.slice(0, DESCRIPTION_LIMIT),
    skills: [],
    experienceMinYears: null,
    experienceMaxYears: null,
    engagement,
    contractMonths: engagement === 'contract' ? role.contractMonths : null,
    payPeriod: period,
    payCurrency,
    payMinInr: figure(pay?.min),
    payMaxInr: figure(pay?.max),
    applyMethod: 'kaam',
    applyLink: null,
    questions: [],
  };
}
