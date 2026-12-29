import { expect, it } from 'vitest';
import { hasOnlyNumbersOf } from './same-numbers';

it('holds a text to the numbers of its source, small ones and words too', () => {
  const source = 'Cut billing from 12 minutes to five, for 1,200 people.';
  expect(hasOnlyNumbersOf('From 12 to 5, for 1200 people.', source)).toBe(true);
  expect(hasOnlyNumbersOf('From twelve minutes to five.', source)).toBe(true);
  expect(hasOnlyNumbersOf('From 12 minutes to 3.', source)).toBe(false);
  expect(hasOnlyNumbersOf('Led three teams.', source)).toBe(false);
  expect(hasOnlyNumbersOf('One of the best weeks.', source)).toBe(true);
});
