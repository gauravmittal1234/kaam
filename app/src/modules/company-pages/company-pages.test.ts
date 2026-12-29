import { describe, expect, it } from 'vitest';
import type { CatalogueJob } from '@/modules/job-search';
import { byTeam, byWeek, mondayOf, ownWords, paySeen, skillsAsked } from './build';

const at = (day: string) => new Date(`${day}+05:30`).getTime();
const job = (more: Partial<CatalogueJob>) =>
  ({
    id: 1,
    title: 'Product Manager',
    department: null,
    family: 'product',
    skills: [],
    postedAt: at('2026-12-28T10:00'),
    firstSeenAt: at('2026-12-28T10:00'),
    closedAt: null,
    payLowInr: null,
    payTopInr: null,
    ...more,
  }) as CatalogueJob;

describe('what the jobs of a company add up to', () => {
  it('weeks begin on Monday at midnight in India', () => {
    expect(mondayOf(at('2026-12-28T00:00'))).toBe(at('2026-12-28T00:00'));
    expect(mondayOf(at('2026-12-27T23:59'))).toBe(at('2026-12-21T00:00'));
  });

  it('counts jobs by the week they opened in, with those closed since', () => {
    const weeks = byWeek(
      [
        job({}),
        job({ postedAt: null, firstSeenAt: at('2026-12-21T00:00') }),
        job({ postedAt: at('2026-12-22T00:00'), closedAt: at('2026-12-27T00:00') }),
        job({ postedAt: at('2026-01-01T00:00') }),
      ],
      new Date(at('2026-12-29T12:00')),
      3,
    );
    expect(weeks.map(({ opened, stillOpen }) => [opened, stillOpen])).toEqual([
      [0, 0],
      [2, 1],
      [1, 1],
    ]);
  });

  it('puts the team with most that fits first, and names one by its work where it has no name', () => {
    const jobs = [
      job({ id: 1, department: 'Growth' }),
      job({ id: 2, department: 'Growth' }),
      job({ id: 3 }),
      job({ id: 4 }),
    ];
    const teams = byTeam(jobs, ({ id }) => (id === 4 ? 90 : null));
    expect(teams.map((team) => [team.name, team.fits])).toEqual([
      ['Product', 1],
      ['Growth', 0],
    ]);
    expect(teams[0]!.jobs[0]!.id).toBe(4);
  });

  it('states pay only from postings that state it', () => {
    expect(paySeen([job({})])).toBeNull();
    expect(
      paySeen([
        job({ payLowInr: 20, payTopInr: 30 }),
        job({ id: 2, payTopInr: 50, postedAt: at('2026-12-01T00:00') }),
        job({ id: 3 }),
      ]),
    ).toMatchObject({
      low: 20,
      top: 50,
      from: at('2026-12-01T00:00'),
      jobs: [{ id: 2 }, { id: 1 }],
    });
  });

  it('ranks skills by how many postings name them', () => {
    expect(skillsAsked([job({ skills: ['SQL', 'Excel'] }), job({ skills: ['SQL'] })])).toEqual([
      { skill: 'SQL', count: 2 },
      { skill: 'Excel', count: 1 },
    ]);
  });
});

describe('what a company says it does', () => {
  const read = (text: string, title: string | null = null) =>
    ownWords('Tidewater Pay (fictional)', [{ title, text }]);
  it('is a sentence of its own posting, or nothing', () => {
    expect(read('Apply now. Tidewater Pay builds payment tools for shops.')).toBe(
      'Tidewater Pay builds payment tools for shops.',
    );
    expect(read('Tidewater Pay is looking for a designer.')).toBeNull();
    expect(read('Payments move money. You will like it here.')).toBeNull();
  });
  it('takes what stands under "About us"', () => {
    expect(read('Payments for small shops. Based in Pune.', 'About us')).toContain(
      'Payments for small shops.',
    );
  });
});
