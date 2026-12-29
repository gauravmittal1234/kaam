import { expect, it } from 'vitest';
import { evidencePairs, postingSections, workLine } from './evidence';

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
    missing: [],
    yours: {
      text: 'Led pricing for 3 markets',
      where: 'Product Manager, Lantern',
      title: 'Product Manager',
      company: 'Lantern',
    },
  });
  expect(pairs[2]?.yours).toBeNull();
});

it('says which part of a line is not met, and puts what is met whole first', () => {
  const pairs = evidencePairs(
    'What we look for:\n• Roadmapping and stakeholder management\n• Work in SQL every week',
    { ...PERSON, skills: [{ name: 'Roadmapping' }, { name: 'SQL' }] },
  );
  expect(pairs.map(({ skill, missing }) => [skill, missing])).toEqual([
    ['SQL', []],
    ['Roadmapping', ['Stakeholder management']],
  ]);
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

it('reads typed dashes as bullets, and a list of skills as its names', () => {
  const typed = `You will own payouts.

- Pricing tests with merchants
* SQL every week
– A/B testing

Skills: Figma, Rust
Experience: 5 to 9 years`;
  expect(evidencePairs(typed, PERSON, 9).map((pair) => pair.need)).toEqual([
    'Pricing tests with merchants',
    'A/B testing',
    'SQL every week',
    'Figma',
  ]);
  // A typed bullet is never taken for a heading.
  expect(postingSections('- Own these:\n- Pricing\nMore about us:\n- Small team')).toEqual([
    { title: null, text: '- Own these:\n- Pricing' },
    { title: 'More about us', text: '- Small team' },
  ]);
});

it('quotes one line about the work, from the part that says so, or how it opens', () => {
  expect(workLine(POSTING)).toBe('Run pricing for new payment methods');
  expect(workLine('Own the checkout. Then more.')).toContain('Own the checkout.');
  expect(workLine('')).toBeNull();
});
