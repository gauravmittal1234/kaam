import { expect, it } from 'vitest';
import { composeDescription, splitPosted } from './posted-text';

const typed = {
  description: 'Own payouts.\n\n- SQL every week',
  skills: ['SQL', 'Pricing'],
  experienceMinYears: 5,
  experienceMaxYears: 9 as number | null,
};

it('takes the facts that were added to a post back out of its text', () => {
  expect(splitPosted(composeDescription(typed))).toEqual({
    description: typed.description,
    skills: ['SQL', 'Pricing'],
    experience: '5 to 9 years',
  });
  expect(
    splitPosted(composeDescription({ ...typed, skills: [], experienceMaxYears: null })),
  ).toEqual({ description: typed.description, skills: [], experience: '5 years or more' });
  // Stored before "1 year" was written as one.
  expect(splitPosted('Own payouts.\n\nExperience: 1 years').experience).toBe('1 year');
});

it('leaves every word that was typed where it is', () => {
  for (const text of ['Own payouts.', 'Skills: SQL\n\nOwn payouts.', 'We ask:\nSkills: SQL'])
    expect(splitPosted(text)).toEqual({ description: text, skills: [], experience: null });
});
