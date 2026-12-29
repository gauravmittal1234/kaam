import { describe, expect, it } from 'vitest';
import { backgroundOf, backgroundText } from './background';

const NOW = new Date('2026-12-29T06:00:00Z');
const resume = (...jobs: string[]) =>
  ['Asha Sample', 'Product Manager · Pune', '', 'Experience', ...jobs, '', 'Skills', 'SQL'].join(
    '\n',
  );
const say = (...jobs: string[]) => backgroundText(backgroundOf(resume(...jobs), NOW));

describe('the job and the years a resume states', () => {
  it('names the job held now and counts the years behind it', () => {
    expect(
      say(
        'Product Manager — Lantern Labs · Jan 2022 to now · Pune',
        '• Led the 2019 launch',
        'Analyst — Paper Kite · Jun 2018 to Dec 2021',
      ),
    ).toEqual(['Product Manager at Lantern Labs', '8 years of experience']);
  });

  it('counts jobs held at the same time once, and leaves gaps out', () => {
    expect(
      say(
        'Advisor — Blue Finch · Jan 2023 to now',
        'Product Manager — Lantern Labs · Jan 2022 to now',
        'Analyst — Paper Kite · Jan 2016 to Dec 2017',
      ),
    ).toEqual(['Advisor at Blue Finch', '7 years of experience']);
  });

  it('says a job that has ended is the last one, wherever it stands in the list', () => {
    expect(
      say('Analyst — Paper Kite · 2015 to 2017', 'Product Manager — Lantern Labs · 2017 to 2024'),
    ).toEqual(['Last job: Product Manager at Lantern Labs', '9 years of experience']);
  });

  it('gives no number when a job has no dates, or half of them', () => {
    expect(say('Product Manager — Lantern Labs · Jan 2022 to now', 'Analyst — Paper Kite')).toEqual(
      ['Product Manager at Lantern Labs'],
    );
    expect(say('Analyst — Paper Kite · from 2019')).toEqual(['Last job: Analyst at Paper Kite']);
  });

  it('says less than a year in words', () => {
    expect(say('Intern — Paper Kite · Aug 2026 to now')).toEqual([
      'Intern at Paper Kite',
      'Under 1 year of experience',
    ]);
  });

  it('says nothing when the resume has no jobs or is written another way', () => {
    expect(backgroundText(backgroundOf('Asha Sample\nI like payments.', NOW))).toEqual([]);
    expect(backgroundText(backgroundOf('', NOW))).toEqual([]);
  });

  it('never counts a period that ends before it starts, or lies ahead', () => {
    expect(say('Analyst — Paper Kite · 2022 to 2019')).toEqual(['Last job: Analyst at Paper Kite']);
    expect(say('Analyst — Paper Kite · Jan 2028 to now')).toEqual(['Analyst at Paper Kite']);
  });
});
