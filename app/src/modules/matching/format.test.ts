import { describe, expect, it } from 'vitest';
import {
  descriptionBlocks,
  filtersToQuery,
  formatDay,
  formatPay,
  postedAgo,
  whereText,
} from './format';
import { DEFAULT_FILTERS } from './types';

describe('formatPay', () => {
  it('writes rupees the Indian way and says the period', () => {
    expect(formatPay({ min: 4_500_000, max: 6_000_000, currency: 'INR', interval: 'year' })).toBe(
      '₹45,00,000 to ₹60,00,000 a year',
    );
    expect(formatPay({ min: null, max: 400_000, currency: 'INR', interval: 'month' })).toBe(
      'Up to ₹4,00,000 a month',
    );
    expect(formatPay({ min: 90_000, max: null, currency: 'USD', interval: 'year' })).toBe(
      'From US$90,000 a year',
    );
    expect(formatPay({ min: 50, max: 50, currency: 'EUR', interval: 'hour' })).toBe('€50 an hour');
  });

  it('says so when the posting gives no period, instead of assuming a year', () => {
    expect(formatPay({ min: 100_000, max: 150_000, currency: 'USD', interval: 'unstated' })).toBe(
      'US$100,000 to US$150,000 (the posting does not say per what period)',
    );
  });
});

describe('dates', () => {
  const now = new Date('2026-12-26T06:00:00Z');
  it('writes a day in India time', () => {
    expect(formatDay(new Date('2026-12-25T20:00:00Z'))).toBe('26 Dec 2026');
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
        city: 'Delhi NCR',
        remoteOnly: true,
        fundingStage: 'Series A',
        companySize: '51-200',
        industry: 'Fintech',
        postedWithinDays: 7,
        page: 3,
      }),
    ).toBe(
      '?view=outside&sort=newest&q=pay+%26+co&city=Delhi+NCR&remote=1&stage=Series+A&size=51-200&industry=Fintech&posted=7&page=3',
    );
  });
  it('lets one part be changed', () => {
    expect(filtersToQuery({ ...DEFAULT_FILTERS, page: 4 }, { view: 'saved', page: 1 })).toBe(
      '?view=saved',
    );
  });
});
