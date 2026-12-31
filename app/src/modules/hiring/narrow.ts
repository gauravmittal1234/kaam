import { noticeText } from '@/lib/shared-facts';
import type { QuestionKind } from './question-rules';

/**
 * Narrowing and ordering the people who applied to one company, by what each of them sent and
 * nothing else. The database does it, over all of them: `loadApplicants`. The choices are in the address, so a list can be kept or passed on. The
 * words of a search are not: they can be somebody's name.
 * Safe to import from client components.
 */

export const APPLICANT_SORTS = ['waiting', 'newest', 'years'] as const;
export type ApplicantSort = (typeof APPLICANT_SORTS)[number];

export interface Narrowing {
  sort: ApplicantSort;
  /** Words from their name, idea, current work or resume. */
  words: string;
  /** At least this many years, by the dates on the resume they sent. */
  minYears: number | null;
  /** In lower case, any of them. Only people who shared it can match. */
  cities: string[];
  /** At most this many days, of those who shared it. */
  maxNotice: number | null;
  /**
   * One question of the role and what was answered to it: "yes" or "no", the place of a choice in
   * its list, or the least a number may be. Never words somebody wrote.
   */
  answer: { questionId: number; value: string } | null;
}

export const NOT_NARROWED: Narrowing = {
  sort: 'waiting',
  words: '',
  minYears: null,
  cities: [],
  maxNotice: null,
  answer: null,
};

/** With fewer people than this, reading them all is quicker than choosing. */
export const NARROW_FROM = 6;
const WORDS_LIMIT = 80;
const YEARS = [2, 4, 6, 8, 10, 15];
const NOTICE = [0, 15, 30, 45, 60, 90];

const whole = (raw: string | undefined, max: number) =>
  raw && /^\d{1,3}$/.test(raw) && Number(raw) <= max ? Number(raw) : null;

export const searchWords = (typed: string) =>
  typed
    .replace(/[\s\u0000-\u001f]+/g, ' ')
    .trim()
    .slice(0, WORDS_LIMIT);

const ANSWER = /^([1-9]\d{0,8})\.(yes|no|\d{1,7})$/;
function answerFrom(raw: string | undefined): Narrowing['answer'] {
  const [, questionId, value] = ANSWER.exec(raw ?? '') ?? [];
  return questionId && value ? { questionId: Number(questionId), value } : null;
}

/** As an address is read: a name may stand in it more than once. */
export type Query = Record<string, string | string[] | undefined>;
const allOf = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** The pairs of `narrowingQuery` as an address is read. */
export function byName(pairs: [name: string, value: string][]): Query {
  const query: Record<string, string[]> = {};
  for (const [name, value] of pairs) (query[name] ??= []).push(value);
  return query;
}

export function narrowingFrom(query: Query, words = ''): Narrowing {
  const one = (key: string) => allOf(query[key])[0];
  const cities = allOf(query.city).map((city) => city.trim().toLowerCase().slice(0, 80));
  return {
    sort: APPLICANT_SORTS.find((sort) => sort === one('sort')) ?? 'waiting',
    // Kept words count only where the address says that this list is searched.
    words: one('search') === '1' ? searchWords(words) : '',
    minYears: whole(one('years'), 60) || null,
    cities: [...new Set(cities.filter(Boolean))].slice(0, 12),
    maxNotice: whole(one('notice'), 365),
    answer: answerFrom(one('answer')),
  };
}

/**
 * The part of the address that holds it: never the words, only that there are some, and nothing
 * for what is as usual. A link from another page has none, so an old search does not come back.
 */
export function narrowingQuery({
  sort,
  words,
  minYears,
  cities,
  maxNotice,
  answer,
}: Narrowing): [name: string, value: string][] {
  const all: [string, string][] = [
    ['search', words === '' ? '' : '1'],
    ['years', minYears === null ? '' : String(minYears)],
    ...cities.map((city): [string, string] => ['city', city]),
    ['notice', maxNotice === null ? '' : String(maxNotice)],
    ['answer', answer ? `${answer.questionId}.${answer.value}` : ''],
    ['sort', sort === 'waiting' ? '' : sort],
  ];
  return all.filter(([, value]) => value !== '');
}

/** Somebody may be left out. An order leaves out nobody. */
export const isNarrowed = ({ words, minYears, cities, maxNotice, answer }: Narrowing) =>
  words !== '' || minYears !== null || cities.length > 0 || maxNotice !== null || answer !== null;

/** People who are the same in what can be chosen by, and how many they are. */
export interface Alike {
  years: number | null;
  city: string | null;
  noticeDays: number | null;
  count: number;
}
/** So many gave this answer to this question. */
export interface AnswerCount {
  questionId: number;
  answer: string;
  count: number;
}

export interface Asked {
  id: number;
  kind: QuestionKind;
  prompt: string;
  options: string[];
}
const isAnswer = (question: Asked, given: string, value: string) =>
  question.kind === 'number'
    ? /^\d+$/.test(value) && Number(given) >= Number(value)
    : question.kind === 'choice'
      ? given === question.options[Number(value)]
      : given === value;

export interface Choice {
  value: string;
  label: string;
  count: number;
}
export interface NarrowChoices {
  years: Choice[];
  cities: Choice[];
  notice: Choice[];
  /** Per question of the one role that is shown. A short answer is read, not chosen by. */
  answers: { questionId: number; prompt: string; choices: Choice[] }[];
}

const NUMBERS = [1, 2, 3, 5, 8, 10, 15, 30, 45, 60, 90];
const choicesOf = (question: Asked): Omit<Choice, 'count'>[] =>
  question.kind === 'yes_no'
    ? [
        { value: 'yes', label: 'Yes' },
        { value: 'no', label: 'No' },
      ]
    : question.kind === 'choice'
      ? question.options.map((label, index) => ({ value: String(index), label }))
      : question.kind === 'number'
        ? NUMBERS.map((least) => ({ value: String(least), label: `${least} or more` }))
        : [];

const countOf = <T extends { count: number }>(all: T[], isIn: (each: T) => boolean) =>
  all.reduce((sum, each) => (isIn(each) ? sum + each.count : sum), 0);

function answerChoices(
  given: AnswerCount[],
  questions: Asked[],
  total: number,
): NarrowChoices['answers'] {
  return questions
    .map((question) => {
      const choices = choicesOf(question)
        .map((choice) => ({
          ...choice,
          count: countOf(
            given,
            (each) =>
              each.questionId === question.id && isAnswer(question, each.answer, choice.value),
          ),
        }))
        .filter(({ count }) => count > 0 && count < total);
      return {
        questionId: question.id,
        prompt: question.prompt,
        choices:
          question.kind === 'number'
            ? choices.filter((choice, index) => choice.count !== choices[index + 1]?.count)
            : choices,
      };
    })
    .filter(({ choices }) => choices.length > 0);
}

/** The choices that tell these people apart: one that leaves nobody, or everybody, is not offered. */
export function choicesFor(
  people: Alike[],
  questions: Asked[] = [],
  given: AnswerCount[] = [],
): NarrowChoices {
  const total = countOf(people, () => true);
  const helps = ({ count }: Choice) => count > 0 && count < total;
  const cities = new Map<string, Choice>();
  for (const { city, count } of people) {
    if (!city) continue;
    const value = city.toLowerCase();
    const known = cities.get(value);
    if (known) known.count += count;
    else cities.set(value, { value, label: city, count });
  }
  const upTo = NOTICE.map((days) => ({
    value: String(days),
    label: days === 0 ? noticeText(0) : `Up to ${days} days`,
    count: countOf(people, ({ noticeDays }) => noticeDays !== null && noticeDays <= days),
  })).filter(helps);
  return {
    years: YEARS.map((least) => ({
      value: String(least),
      label: `${least} years or more`,
      count: countOf(people, ({ years }) => (years ?? -1) >= least),
    })).filter(helps),
    cities: [...cities.values()]
      .filter(helps)
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    answers: answerChoices(given, questions, total),
    // "Up to 60" that finds nobody "Up to 45" does not is the same choice twice.
    notice: upTo.filter((choice, index) => choice.count !== upTo[index - 1]?.count),
  };
}
