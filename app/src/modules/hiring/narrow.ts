import { noticeText, type SharedFacts } from '@/lib/shared-facts';
import type { QuestionKind } from './question-rules';

/**
 * Narrowing and ordering the people who applied to one company. It works on what each of them
 * sent and nothing else. The choices are in the address, so a list can be kept or passed on. The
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
    words: searchWords(words),
    minYears: whole(one('years'), 60) || null,
    cities: [...new Set(cities.filter(Boolean))].slice(0, 12),
    maxNotice: whole(one('notice'), 365),
    answer: answerFrom(one('answer')),
  };
}

/** The part of the address that holds it: never the words, and nothing for what is as usual. */
export function narrowingQuery({
  sort,
  minYears,
  cities,
  maxNotice,
  answer,
}: Narrowing): [name: string, value: string][] {
  const all: [string, string][] = [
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

interface Person {
  background: { years: number | null };
  shared: SharedFacts;
  receivedAt: Date;
  answers?: { questionId: number; answer: string }[];
}

interface Asked {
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

/** Did they answer this question so? A question the role no longer asks finds everybody. */
export function answersFit(
  person: Pick<Person, 'answers'>,
  questions: Asked[],
  { answer }: Pick<Narrowing, 'answer'>,
): boolean {
  const question = answer && questions.find(({ id }) => id === answer.questionId);
  if (!question) return true;
  const given = person.answers?.find(({ questionId }) => questionId === question.id);
  return given !== undefined && isAnswer(question, given.answer, answer.value);
}

/** Everything but the words, which the database looks for, and the answers. */
export const fits = (person: Person, { minYears, cities, maxNotice }: Narrowing): boolean =>
  (minYears === null || (person.background.years ?? -1) >= minYears) &&
  (cities.length === 0 || cities.includes(person.shared.city?.toLowerCase() ?? '')) &&
  (maxNotice === null ||
    (person.shared.noticeDays !== null && person.shared.noticeDays <= maxNotice));

/** They arrive with whoever waits first, the newest first in each part. */
export function inOrder<T extends Person>(people: T[], sort: ApplicantSort): T[] {
  if (sort === 'waiting') return people;
  const newest = (a: T, b: T) => b.receivedAt.getTime() - a.receivedAt.getTime();
  if (sort === 'newest') return [...people].sort(newest);
  return [...people].sort(
    (a, b) => (b.background.years ?? -1) - (a.background.years ?? -1) || newest(a, b),
  );
}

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

function answerChoices(people: Person[], questions: Asked[]): NarrowChoices['answers'] {
  return questions
    .map((question) => {
      const choices = choicesOf(question)
        .map((choice) => ({
          ...choice,
          count: people.filter((person) =>
            answersFit(person, [question], {
              answer: { questionId: question.id, value: choice.value },
            }),
          ).length,
        }))
        .filter(({ count }) => count > 0 && count < people.length);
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
export function choicesFor(people: Person[], questions: Asked[] = []): NarrowChoices {
  const helps = ({ count }: Choice) => count > 0 && count < people.length;
  const cities = new Map<string, Choice>();
  for (const { shared } of people) {
    if (!shared.city) continue;
    const value = shared.city.toLowerCase();
    const known = cities.get(value);
    if (known) known.count += 1;
    else cities.set(value, { value, label: shared.city, count: 1 });
  }
  const upTo = NOTICE.map((days) => ({
    value: String(days),
    label: days === 0 ? noticeText(0) : `Up to ${days} days`,
    count: people.filter(({ shared }) => shared.noticeDays !== null && shared.noticeDays <= days)
      .length,
  })).filter(helps);
  return {
    years: YEARS.map((years) => ({
      value: String(years),
      label: `${years} years or more`,
      count: people.filter(({ background }) => (background.years ?? -1) >= years).length,
    })).filter(helps),
    cities: [...cities.values()]
      .filter(helps)
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    answers: answerChoices(people, questions),
    // "Up to 60" that finds nobody "Up to 45" does not is the same choice twice.
    notice: upTo.filter((choice, index) => choice.count !== upTo[index - 1]?.count),
  };
}
