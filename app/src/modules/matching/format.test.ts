import { describe, expect, it } from 'vitest';
import { descriptionBlocks } from '@/lib/description-blocks';
import { fewDetails, filtersToQuery, formatDay, postedAgo, postedWhen, whereText } from './format';
import { DEFAULT_FILTERS } from './types';

describe('dates', () => {
  const now = new Date('2026-12-26T06:00:00Z');
  it('writes a day in India time', () => {
    expect(formatDay(new Date('2026-12-25T20:00:00Z'))).toBe('26 Dec');
    // Far away, the year is said.
    expect(formatDay(new Date('2019-12-25T20:00:00Z'))).toBe('26 Dec 2019');
  });
  it('says how long ago a role was posted', () => {
    expect(postedAgo(new Date('2026-12-26T01:00:00Z'), now)).toBe('Posted today');
    expect(postedAgo(new Date('2026-12-25T01:00:00Z'), now)).toBe('Posted yesterday');
    expect(postedAgo(new Date('2026-12-14T06:00:00Z'), now)).toBe('Posted 12 days ago');
    expect(postedAgo(new Date('2026-09-01T06:00:00Z'), now)).toBe('Posted 1 Sep 2026');
    expect(postedAgo(null, now)).toBe('No posting date given');
    // A date in the future is a mistake in the posting, not something to repeat.
    expect(postedAgo(new Date('2027-01-05T06:00:00Z'), now)).toBe('Posted today');
  });
  it('drops the word where a label has already said it', () => {
    expect(postedWhen(new Date('2026-12-26T01:00:00Z'), now)).toBe('Today');
    expect(postedWhen(new Date('2026-12-14T06:00:00Z'), now)).toBe('12 days ago');
    expect(postedWhen(null, now)).toBe('No date given');
  });
});

describe('whereText', () => {
  it('lists cities and says what kind of remote', () => {
    expect(whereText(['Bengaluru', 'Pune'], null)).toBe('Bengaluru, Pune');
    expect(whereText([], 'india')).toBe('Remote in India');
    expect(whereText(['Pune'], 'india')).toBe('Pune or remote in India');
    expect(whereText([], 'unclear')).toBe('Remote, countries not stated');
    expect(whereText([], null)).toBe('India');
    expect(whereText(['A', 'B', 'C', 'D', 'E'], null)).toBe('A, B, C and 2 more');
  });
});

describe('descriptionBlocks', () => {
  it('splits text into paragraphs and bullet lists', () => {
    expect(
      descriptionBlocks('Own checkout.\n\nWhat you will do:\n\n• Ship\n• Measure\n\nApply soon.'),
    ).toEqual([
      { kind: 'paragraph', text: 'Own checkout.' },
      { kind: 'paragraph', text: 'What you will do:' },
      { kind: 'list', items: ['Ship', 'Measure'] },
      { kind: 'paragraph', text: 'Apply soon.' },
    ]);
  });
  it('keeps markup as plain characters and drops empty lines', () => {
    expect(descriptionBlocks('<script>alert(1)</script>\n\n\n•  \n• <b>x</b>')).toEqual([
      { kind: 'paragraph', text: '<script>alert(1)</script>' },
      { kind: 'list', items: ['<b>x</b>'] },
    ]);
    expect(descriptionBlocks('  ')).toEqual([]);
  });
});

describe('filtersToQuery', () => {
  it('writes only what differs from the defaults', () => {
    expect(filtersToQuery(DEFAULT_FILTERS)).toBe('');
    expect(
      filtersToQuery({
        ...DEFAULT_FILTERS,
        view: 'outside',
        sort: 'newest',
        search: 'pay & co',
        cities: ['Delhi NCR', 'Pune'],
        isRemote: true,
        fundingStage: 'Series A',
        companySize: '51-200',
        industry: 'Fintech',
        postedWithinDays: 7,
        page: 3,
      }),
    ).toBe(
      '?view=outside&sort=newest&q=pay+%26+co&city=Delhi+NCR&city=Pune&remote=1&stage=Series+A&size=51-200&industry=Fintech&posted=7&page=3',
    );
  });
  it('lets one part be changed', () => {
    expect(filtersToQuery({ ...DEFAULT_FILTERS, page: 4 }, { view: 'saved', page: 1 })).toBe(
      '?view=saved',
    );
  });
});

describe('fewDetails', () => {
  const skills = (count: number) => [
    {
      kind: 'fit' as const,
      dimension: 'skills' as const,
      text: `Mentions ${count} of your skills: SQL.`,
    },
  ];
  it('speaks up when no pay is stated and at most one skill is named', () => {
    expect(fewDetails({ pay: null, reasons: skills(1) })).toBe(
      'Few details in the post: pay is not stated, and it names one of your skills.',
    );
    expect(fewDetails({ pay: null, reasons: [] })).toContain('names none of your skills');
  });
  it('is quiet when there is something to go on', () => {
    expect(fewDetails({ pay: null, reasons: skills(2) })).toBeNull();
    expect(fewDetails({ pay: {}, reasons: [] })).toBeNull();
  });
});
