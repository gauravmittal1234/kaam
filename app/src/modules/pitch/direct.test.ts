import { describe, expect, it } from 'vitest';
import {
  claimsAJob,
  datesIn,
  keepWhyNow,
  NO_POSTING_LINE,
  saysNoPosting,
  withoutJobClaims,
  withWhyNow,
} from './direct';
import type { EvidenceSource } from './types';

const NOW = new Date('2026-12-29T00:00:00Z');
const page = (text: string, id = 'page-4'): EvidenceSource => ({
  id,
  kind: 'web_page',
  label: 'tidewater.example: Blog',
  url: 'https://tidewater.example/blog',
  fetchedAt: NOW,
  text,
});
const BLOG = 'News. 12 November 2026: We opened card machines to shops in Pune. Read more.';
const why = {
  sentence: 'On 12 November 2026 you opened card machines to shops in Pune.',
  sourceId: 'page-4',
  quote: '12 November 2026: We opened card machines to shops in Pune.',
};

describe('datesIn', () => {
  it.each([
    ['12 November 2026', '2026-11-12'],
    ['12th Nov, 2026', '2026-11-12'],
    ['Nov 12, 2026', '2026-11-12'],
    ['November 2026', '2026-11-01'],
    ['2026-11-12', '2026-11-12'],
  ])('reads %s', (text, iso) => {
    expect(datesIn(`On ${text} it opened.`).map((d) => d.toISOString().slice(0, 10))).toEqual([
      iso,
    ]);
  });
  it('does not take a year, or a day with no year, for a date', () => {
    expect(datesIn('Started in 2019. Open until 12 November. May 20 people join?')).toEqual([]);
  });
});

describe('keepWhyNow', () => {
  it('keeps a dated line of the company’s own page', () => {
    expect(keepWhyNow(why, [page(BLOG)], NOW)).toBe(why.sentence);
  });
  it('drops it with no date, an old date, a coming date or a date the sentence leaves out', () => {
    const quote = 'We opened card machines to shops in Pune.';
    expect(keepWhyNow({ ...why, quote }, [page(BLOG)], NOW)).toBeNull();
    const old = BLOG.replace('2026', '2025');
    expect(
      keepWhyNow(
        {
          ...why,
          sentence: why.sentence.replace('2026', '2025'),
          quote: why.quote.replace('2026', '2025'),
        },
        [page(old)],
        NOW,
      ),
    ).toBeNull();
    expect(keepWhyNow(why, [page(BLOG)], new Date('2026-10-01'))).toBeNull();
    expect(
      keepWhyNow({ ...why, sentence: 'You opened card machines in Pune.' }, [page(BLOG)], NOW),
    ).toBeNull();
  });
  it('drops a quote that is not on the page, and a page that is not the company’s', () => {
    expect(keepWhyNow(why, [page('Nothing here.')], NOW)).toBeNull();
    expect(keepWhyNow({ ...why, sourceId: 'news-1' }, [page(BLOG, 'news-1')], NOW)).toBeNull();
    expect(keepWhyNow(null, [page(BLOG)], NOW)).toBeNull();
  });
});

describe('job claims', () => {
  it.each([
    'Your post says the role owns checkout.',
    'This role is a fit for me.',
    'I am applying for the open position.',
    'I saw that you are hiring designers.',
    'You recently raised money.',
  ])('finds %s', (text) => expect(claimsAJob(text)).toBe(true));
  it.each([
    'I would measure where merchants drop off.',
    'Tidewater Pay helps 12,000 small merchants take payments.',
    'My role at Lantern Labs was to run pricing.',
  ])('leaves %s', (text) => expect(claimsAJob(text)).toBe(false));
  it('takes them out of a body and leaves the rest', () => {
    expect(withoutJobClaims('email', 'Hello,\n\nYour post says so. I would test it.\n\nAsha')).toBe(
      'Hello,\n\nI would test it.\n\nAsha',
    );
  });
});

it('puts why now first, after the greeting', () => {
  expect(withWhyNow('Hi Mira,\n\nI would test it.\n\nAsha', why.sentence)).toBe(
    `Hi Mira,\n\n${why.sentence} I would test it.\n\nAsha`,
  );
});

it('knows whether an email is honest about there being no posting', () => {
  expect(saysNoPosting(`Hi,\n\n${NO_POSTING_LINE}`)).toBe(true);
  expect(saysNoPosting('I know you have not advertised an opening.')).toBe(true);
  expect(saysNoPosting('I would like to work on your checkout.')).toBe(false);
  expect(claimsAJob(NO_POSTING_LINE)).toBe(false);
});
