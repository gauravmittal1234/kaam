import { describe, expect, it } from 'vitest';
import { figureProblems } from './figures';

const FACTS = [
  'Fixed pay: ₹48,00,000 a year. Variable pay: ₹6,00,000 a year. ESOP: 0.05%, four-year vesting.',
  'Similar roles state ₹45 lakh to ₹62 lakh a year in 12 postings.',
  'Asking for: fixed pay of ₹52,00,000 a year, joining bonus of ₹3,00,000. Reason: 6 years in payments.',
];
const problems = (text: string) => figureProblems(text, FACTS);

describe('figures in a draft', () => {
  it.each([
    'Could we move fixed pay from ₹48 lakh to ₹52 lakh a year?',
    'Could we move fixed pay from 48 to 52 lakh?',
    'Could we make it ₹52L, or 52 LPA?',
    'Could we make it ₹52-lakh a year?',
    'Rs. 52,00,000 a year and INR 3,00,000 on joining.',
    'Similar roles state ₹45-62 lakh a year.',
    'I have spent 6 years in payments, and 12 postings say so.',
    'The 0.05% is clear.',
    'No figures at all.',
  ])('allows what the facts hold: %s', (text) => {
    expect(problems(text)).toEqual([]);
  });

  it.each([
    ['₹54 lakh', 'Could we say ₹54 lakh?'],
    ['a difference it worked out', 'That is ₹4 lakh more.'],
    ['a percentage it worked out', 'That is 8% more.'],
    ['a wrong unit', 'I would like ₹52 crore.'],
    ['a small number turned into lakh', 'I would like ₹12 lakh.'],
    ['a yearly figure as a monthly one', 'I would like ₹52 lakh a month.'],
    ['a figure in words', 'I would like fifty-five lakh.'],
    ['a figure in words, over a line break', 'I would like fifty\nlakh.'],
    ['a round figure in words', 'I would like half a crore.'],
    ['other digits', 'I would like ₹५५ lakh.'],
    ['a decimal', 'I would like ₹52.5 lakh.'],
    ['thousands', 'I would like 500k more.'],
    ['a range with one invented end', 'Similar roles state 45 to 70 lakh.'],
  ])('refuses %s', (_name, text) => {
    expect(problems(text)).not.toEqual([]);
  });
});
