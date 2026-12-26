import { expect, it } from 'vitest';
import { factsIn } from './facts';

it.each([
  ['forty five lakhs', ['4500000']],
  ['₹45 lakh', ['4500000']],
  ['45 LPA, 45L or 0.45 cr', ['4500000']],
  ['4,500,000 and 45,00,000', ['4500000']],
  ['two lakh fifty thousand', ['250000']],
  ['a hundred and five people', ['105']],
  ['three hundred', ['300']],
  ['4.5 lakhs', ['450000']],
  ['11% or eleven percent', ['11']],
  ['two, three or four rounds', ['2', '3', '4']],
  ['45 lakhs, 6 people', ['4500000', '6']],
  ['30-40 lakhs', ['30', '4000000']],
  ['5k users at 9:30', ['5000', '9', '30']],
  ['the 3rd of March, a Friday', ['3', 'march', 'friday']],
  ['the second round, in Sept or on Tue', ['2', 'september', 'tuesday']],
  ['You may march on, one by one, tomorrow', ['tomorrow']],
  ['Nothing here', []],
])('reads "%s"', (text, facts) => {
  expect([...factsIn(text, false)].sort()).toEqual([...facts].sort());
});

it('counts the parts of an amount as said', () => {
  expect([...factsIn('forty five lakhs in may', true)].sort()).toEqual(['45', '4500000', 'may']);
});

it('ends on any text', () => {
  for (const text of ['', 'and and and', 'hundred hundred thousand', '1 2 3 4', 'zero zero']) {
    expect(() => factsIn(text, true)).not.toThrow();
  }
});
