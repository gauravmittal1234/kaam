import { describe, expect, it } from 'vitest';
import {
  byName,
  choicesFor,
  narrowingFrom,
  narrowingQuery,
  NOT_NARROWED,
  type Alike,
  type Narrowing,
} from './narrow';

const alike = (
  years: number | null,
  noticeDays: number | null,
  city: string | null,
  count = 1,
): Alike => ({ years, noticeDays, city, count });
const PEOPLE = [
  alike(3, 60, 'Pune'),
  alike(8, 0, 'pune'),
  alike(null, null, null),
  alike(12, 30, 'Delhi'),
];

describe('narrowing the people who applied', () => {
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
    expect(choicesFor([alike(5, null, null, 40)])).toEqual({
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
      cities: ['new delhi', 'pune'],
      maxNotice: 0,
      answer: { questionId: 12, value: 'yes' },
    };
    const address = byName(narrowingQuery(narrowing));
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

  it('offers answers to choose by, and never words somebody wrote', () => {
    const base = { options: [], prompt: 'Asked' };
    const days = { ...base, id: 1, kind: 'number' as const };
    const how = { ...base, id: 2, kind: 'choice' as const, options: ['Alone', 'Together'] };
    const why = { ...base, id: 3, kind: 'text' as const };
    const given = (questionId: number, answer: string, count: number) => ({
      questionId,
      answer,
      count,
    });
    const { answers } = choicesFor(
      [alike(null, null, null, 9)],
      [days, how, why],
      [given(1, '10', 2), given(1, '3', 7), given(2, 'Together', 4), given(3, 'yes', 1)],
    );
    expect(
      answers.map((each) => [each.questionId, each.choices.map((c) => [c.value, c.count])]),
    ).toEqual([
      [1, [['10', 2]]],
      [2, [['1', 4]]],
    ]);
    expect(narrowingFrom({ answer: '3.<script>' }, '').answer).toBeNull();
  });
});
