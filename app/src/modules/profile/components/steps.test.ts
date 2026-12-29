import { describe, expect, it } from 'vitest';
import type { Reading } from '../checks';
import { closestLine, linesWith, listSteps } from './steps';

const LINES = [
  'Asha Sample',
  'Senior Product Manager - Bengaluru',
  '- Cut checkout drop-off from 31% to 22% in two quarters.',
  'Skills: SQL, Pricing',
];

describe('the resume beside a line', () => {
  it('finds the lines a quote came from, also when it runs over two', () => {
    expect([...linesWith(LINES, ['cut checkout  drop-off from 31%'])]).toEqual([2]);
    expect([
      ...linesWith(
        ['Led the pricing work', 'for three markets'],
        ['Led the pricing work for three markets'],
      ),
    ]).toEqual([0, 1]);
    expect(linesWith(LINES, []).size).toBe(0);
  });

  it('names the nearest line only when one is near', () => {
    expect(closestLine(LINES, 'Cut the checkout drop-off by 9% in a year')).toBe(2);
    expect(closestLine(LINES, 'Bengaluru')).toBe(1);
    expect(closestLine(LINES, 'Ran a restaurant in Goa')).toBeNull();
    expect(closestLine(LINES, '')).toBeNull();
  });
});

describe('listSteps', () => {
  const read: Reading = {
    input: { fullName: 'Asha', headline: 'VP' },
    sources: { fullName: 'Asha', headline: null, 'exp-0': null, 'exp-0-0': null, 'skill-0': null },
  };
  const line = { uid: 'l', ref: 'exp-0-0', text: 'Built it.' };
  const draft = {
    // Left out before: its place is empty, and it can still be gone back to.
    about: { fullName: 'Asha', headline: '', location: 'Pune', summary: '' },
    jobs: [
      {
        uid: 'e0',
        ref: 'exp-0',
        company: 'Lantern Labs',
        title: 'PM',
        location: 'Pune',
        startMonth: '1',
        startYear: '2022',
        endMonth: '',
        endYear: '',
        isCurrent: true,
        highlights: [line, { uid: 'own', ref: null, text: 'Typed.' }],
      },
    ],
    schools: [],
    skills: [
      { uid: 's0', ref: 'skill-0', name: 'Go' },
      { uid: 's1', ref: null, name: 'SQL' },
    ],
  };

  it('asks only about what was not found, in the order of the resume', () => {
    expect(listSteps(draft, read).map(({ key, said, more }) => [key, said, more])).toEqual([
      ['headline', 'VP', undefined],
      ['exp-0', 'PM at Lantern Labs', 'Jan 2022 to now · Pune'],
      ['exp-0-0', 'Built it.', undefined],
      ['skills', 'Go', undefined],
    ]);
  });
});
