import { describe, expect, it } from 'vitest';
import { ASHA } from '../fixtures';
import type { ResumeSource } from '../types';
import { isRightPlace, isSameFact, knownOf } from './check';
import {
  countAsked,
  jobsOf,
  judgeAbout,
  judgeHeadline,
  plainAbout,
  plainHeadlines,
  skillPlan,
} from './plain';
import { ABOUT_MAX, ABOUT_OPENING, HEADLINE_MAX, type Demand, type Wanted } from './types';
import { keepTrue } from './write';

const WANTED: Wanted = { roles: ['Group Product Manager'], places: ['Bengaluru'] };
const DEMAND: Demand = {
  jobs: 4,
  skills: [
    { name: 'SQL', count: 3 },
    { name: 'Tableau', count: 2 },
  ],
};
const NOTHING: Demand = { jobs: 0, skills: [] };
const EMPTY: ResumeSource = {
  ...ASHA,
  headline: null,
  summary: null,
  location: null,
  experience: [],
  education: [],
  skills: [],
};

describe('the words made by rules', () => {
  it('offers three headlines that fit and that only say what the profile says', () => {
    const offers = plainHeadlines(ASHA, WANTED, DEMAND);
    expect(offers).toHaveLength(3);
    const known = knownOf(ASHA, WANTED);
    for (const { text } of offers) {
      expect(text.length).toBeLessThanOrEqual(HEADLINE_MAX);
      expect(known.holds(text), text).toBe(true);
      expect(text).not.toContain('Tableau');
    }
    expect(offers[0]!.text).toContain('SQL');
    expect(offers.find(({ name }) => name === 'What you want next')?.care).toBeTruthy();
  });

  it('never picks for them the headline that says they are looking', () => {
    const thin = { ...ASHA, skills: [], experience: [{ ...ASHA.experience[0]!, highlights: [] }] };
    const [first, second] = plainHeadlines(thin, WANTED, NOTHING);
    expect(first!.care).toBeUndefined();
    expect(second!.care).toBeTruthy();
  });

  it('puts a result in what shows before "see more", and stays within the room', () => {
    const about = plainAbout(ASHA, DEMAND);
    expect(about.slice(0, ABOUT_OPENING)).toContain('31% to 22%');
    expect(about.length).toBeLessThanOrEqual(ABOUT_MAX);
    expect(knownOf(ASHA, WANTED).holds(about)).toBe(true);
  });

  it('has something to say, and nothing false, for an empty profile', () => {
    expect(plainHeadlines(EMPTY, { roles: [], places: [] }, NOTHING)).toEqual([]);
    expect(plainAbout(EMPTY, NOTHING)).not.toMatch(/undefined|null|\n\n\n/);
    expect(jobsOf(EMPTY)).toEqual([]);
    expect(skillPlan(EMPTY, NOTHING)).toEqual({ asked: [], rest: [], missing: [] });
  });

  it('puts asked skills first and names what is missing apart from them', () => {
    const plan = skillPlan(ASHA, DEMAND);
    expect(plan.asked.map(({ name }) => name)).toEqual(['SQL']);
    expect(plan.missing.map(({ name }) => name)).toEqual(['Tableau']);
    expect(plan.rest.length).toBe(ASHA.skills.length - 1);
  });

  it('counts a skill once for each posting', () => {
    const demand = countAsked(['SQL and SQL again, Tableau', 'We use SQL'], ['SQL']);
    expect(demand.jobs).toBe(2);
    expect(demand.skills[0]).toEqual({ name: 'SQL', count: 2 });
  });

  it('judges a headline and an About text by what can be seen in them', () => {
    const weak = judgeHeadline('Product guy', WANTED, DEMAND);
    expect(weak.every(({ isGood }) => !isGood)).toBe(true);
    const good = judgeHeadline(
      'Group Product Manager | SQL | cut drop-off from 31% to 22%',
      WANTED,
      DEMAND,
    );
    expect(good.every(({ isGood }) => isGood)).toBe(true);
    expect(judgeAbout('Hello', WANTED, DEMAND).some(({ isGood }) => isGood)).toBe(false);
  });
});

describe('what the AI may say', () => {
  const known = knownOf(ASHA, WANTED);
  it.each([
    'I cut checkout drop-off from 31% to 22% in two quarters.',
    'At Lantern Labs I lead a team of 9.',
    'I moved 14,000 merchants to a new settlement report.',
  ])('keeps: %s', (text) => expect(known.holds(text)).toBe(true));
  it.each([
    'I cut checkout drop-off by 9%.',
    'I grew repeat orders to ₹4.2 lakh a month.',
    'I worked with Google on payments.',
    'I am an award-winning product manager.',
    'I build dashboards in Tableau.',
    'I am a certified product manager.',
    'I tripled repeat orders.',
  ])('throws away: %s', (text) => expect(known.holds(text)).toBe(false));

  it('does not move a result to another employer', () => {
    expect(isRightPlace('At Lantern Labs I cut drop-off from 31% to 22%.', ASHA)).toBe(true);
    expect(isRightPlace('At Tidewater Example I cut drop-off from 31% to 22%.', ASHA)).toBe(false);
  });

  it('lets a line be put better, never bigger', () => {
    const line = 'Helped 40 stores read their daily sales';
    expect(isSameFact('40 stores can read their daily sales', line, ASHA)).toBe(true);
    expect(isSameFact('Led 40 stores to read their daily sales', line, ASHA)).toBe(false);
    expect(isSameFact('Stores can read their daily sales', line, ASHA)).toBe(false);
    expect(isSameFact('400 stores can read their daily sales', line, ASHA)).toBe(false);
  });

  it('falls back to the own line, keeps lines it passed over, and drops a broken About', () => {
    const kept = keepTrue(
      {
        headlines: [
          'Senior Product Manager at Lantern Labs, payments',
          'Visionary leader at Google',
        ],
        about: 'I won 3 awards. I run 90 teams. I know Google well. I sold 12 firms.',
        jobs: [
          { job: 0, lines: [{ from: 0, text: 'Cut checkout drop-off by 90%' }] },
          { job: 99, lines: [{ from: 0, text: 'Nobody worked here' }] },
        ],
      },
      ASHA,
      WANTED,
    );
    expect(kept.headlines).toEqual(['Senior Product Manager at Lantern Labs, payments']);
    expect(kept.about).toBeNull();
    const [lines] = Object.values(kept.jobs);
    expect(Object.keys(kept.jobs)).toHaveLength(1);
    expect([...lines!].sort()).toEqual([...ASHA.experience[0]!.highlights].sort());
  });
});
