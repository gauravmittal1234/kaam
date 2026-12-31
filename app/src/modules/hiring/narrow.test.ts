import { describe, expect, it } from 'vitest';
import {
  answersFit,
  choicesFor,
  fits,
  inOrder,
  narrowingFrom,
  narrowingQuery,
  NOT_NARROWED,
  type Narrowing,
} from './narrow';

const person = (
  name: string,
  years: number | null,
  noticeDays: number | null,
  city: string | null,
  day: number,
) => ({
  name,
  background: { years },
  shared: { noticeDays, city, isOpenToMove: false },
  receivedAt: new Date(Date.UTC(2026, 11, day)),
});
const PEOPLE = [
  person('waits', 3, 60, 'Pune', 10),
  person('new', 8, 0, 'pune', 20),
  person('silent', null, null, null, 15),
  person('senior', 12, 30, 'Delhi', 5),
];
const names = (change: Partial<Narrowing>) => {
  const narrowing = { ...NOT_NARROWED, ...change };
  return inOrder(
    PEOPLE.filter((each) => fits(each, narrowing)),
    narrowing.sort,
  ).map((each) => each.name);
};

describe('narrowing the people who applied', () => {
  it('finds only people whose resume or whose own words say it', () => {
    expect(names({})).toEqual(['waits', 'new', 'silent', 'senior']);
    expect(names({ minYears: 8 })).toEqual(['new', 'senior']);
    expect(names({ city: 'pune' })).toEqual(['waits', 'new']);
    expect(names({ maxNotice: 30 })).toEqual(['new', 'senior']);
    expect(names({ maxNotice: 30, city: 'delhi' })).toEqual(['senior']);
  });

  it('orders by what was chosen, with unknown years last', () => {
    expect(names({ sort: 'newest' })).toEqual(['new', 'silent', 'waits', 'senior']);
    expect(names({ sort: 'years' })).toEqual(['senior', 'new', 'waits', 'silent']);
  });

  it('offers only choices that tell these people apart', () => {
    const { years, cities, notice } = choicesFor(PEOPLE);
    expect(years.map((choice) => choice.value)).toEqual(['2', '4', '6', '8', '10']);
    expect(cities).toEqual([
      { value: 'pune', label: 'Pune', count: 2 },
      { value: 'delhi', label: 'Delhi', count: 1 },
    ]);
    expect(notice.map((choice) => choice.label)).toEqual([
      'Can join immediately',
      'Up to 30 days',
      'Up to 60 days',
    ]);
    expect(choicesFor([person('one', 5, null, null, 1)])).toEqual({
      years: [],
      cities: [],
      notice: [],
      answers: [],
    });
  });

  it('comes back from the address as it was, and ignores what makes no sense', () => {
    const narrowing: Narrowing = {
      sort: 'years',
      words: 'asha payments',
      minYears: 4,
      city: 'new delhi',
      maxNotice: 0,
      answer: { questionId: 12, value: 'yes' },
    };
    const address = Object.fromEntries(narrowingQuery(narrowing));
    expect(JSON.stringify(address)).not.toContain('asha');
    expect(narrowingFrom(address, narrowing.words)).toEqual(narrowing);
    expect(narrowingFrom({ q: 'asha' }).words).toBe('');
    // A link that does not ask for the search does not bring an old one back.
    expect(narrowingFrom({ stage: 'new' }, 'asha').words).toBe('');
    expect(narrowingQuery(NOT_NARROWED)).toEqual([]);
    expect(narrowingFrom({ sort: 'pay', years: '-1', city: ' ', notice: '9999' })).toEqual(
      NOT_NARROWED,
    );
  });

  it('finds by an answer, and never by words somebody wrote', () => {
    const base = { options: [], prompt: 'Asked' };
    const days = { ...base, id: 1, kind: 'number' as const };
    const how = { ...base, id: 2, kind: 'choice' as const, options: ['Alone', 'Together'] };
    const why = { ...base, id: 3, kind: 'text' as const };
    const given = (answers: [number, string][]) => ({
      ...person('p', null, null, null, 1),
      answers: answers.map(([questionId, answer]) => ({ questionId, answer })),
    });
    const quick = given([
      [1, '10'],
      [2, 'Together'],
      [3, 'yes'],
    ]);
    const slow = given([[1, '3']]);
    const asked = (questionId: number, value: string) => ({ answer: { questionId, value } });
    expect(answersFit(quick, [days, how], asked(1, '5'))).toBe(true);
    expect(answersFit(slow, [days, how], asked(1, '5'))).toBe(false);
    expect(answersFit(quick, [days, how], asked(2, '1'))).toBe(true);
    // Somebody who did not answer is not found by an answer, and is found without one.
    expect(answersFit(slow, [days, how], asked(2, '1'))).toBe(false);
    expect(answersFit(slow, [days, how], { answer: null })).toBe(true);
    // A question of another role, or one no longer asked, hides nobody.
    expect(answersFit(slow, [days], asked(99, 'yes'))).toBe(true);
    const { answers } = choicesFor([quick, slow], [days, how, why]);
    expect(answers.map((each) => each.questionId)).toEqual([1, 2]);
    expect(narrowingFrom({ answer: '3.<script>' }, '').answer).toBeNull();
  });
});
