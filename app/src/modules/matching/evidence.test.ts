import { expect, it } from 'vitest';
import { evidencePairs, postingSections } from './evidence';

const POSTING = `Own the checkout that small businesses use.
What you will do:
• Run pricing for new payment methods
• Work in SQL every week
What we look for:
• Comfort with A/B testing`;
const PERSON = {
  skills: [{ name: 'SQL' }, { name: 'Pricing' }, { name: 'Experiment design' }, { name: 'Figma' }],
  experience: [
    {
      title: 'Product Manager',
      company: 'Lantern',
      highlights: [{ text: 'Led pricing for 3 markets' }, { text: 'Ran 40 A/B tests a year' }],
    },
  ],
};

it('sets the company’s line beside the candidate’s own, and only quotes', () => {
  const pairs = evidencePairs(POSTING, PERSON);
  expect(pairs.map((pair) => pair.skill)).toEqual(['Pricing', 'Experiment design', 'SQL']);
  expect(pairs[0]).toEqual({
    skill: 'Pricing',
    need: 'Run pricing for new payment methods',
    yours: { text: 'Led pricing for 3 markets', where: 'Product Manager, Lantern' },
  });
  expect(pairs[2]?.yours).toBeNull();
});

it('cuts a posting at its own headings and loses no line', () => {
  const sections = postingSections(POSTING);
  expect(sections.map((section) => section.title)).toEqual([
    null,
    'What you will do',
    'What we look for',
  ]);
  expect(
    sections
      .map((section) => section.text)
      .join('\n')
      .match(/•/g),
  ).toHaveLength(3);
  expect(postingSections('Only one line of text.')).toEqual([
    { title: null, text: 'Only one line of text.' },
  ]);
  expect(postingSections('')).toEqual([]);
});
