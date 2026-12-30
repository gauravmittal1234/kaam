import { expect, it } from 'vitest';
import { dayMeant } from './when';

// Saturday, 26 December 2026, in India.
const SAID = new Date('2026-12-26T05:00:00Z');

it.each([
  ['We will tell you tomorrow.', '2026-12-27'],
  ['the day after tomorrow at the latest', '2026-12-28'],
  ['You will hear from us by Wednesday.', '2026-12-30'],
  ['Send it by the 4th of January.', '2027-01-04'],
  ['by January 4', '2027-01-04'],
  ['We come back in two weeks.', '2027-01-09'],
  ['On Saturday, the same time', '2027-01-02'],
  // Two days, or no day: none is given rather than a wrong one.
  ['next Friday', null],
  ['Tuesday or tomorrow', null],
  ['early next week', null],
  ['the 31st of February', null],
  ['We will be in touch.', null],
])('%s', (words, day) => {
  expect(dayMeant(words, SAID)).toBe(day);
});
