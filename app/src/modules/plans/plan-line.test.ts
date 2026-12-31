import { expect, it } from 'vitest';
import { inARow } from './plan-line';

it('puts what is left in one row', () => {
  expect(inARow(['4 pitches'])).toBe('4 pitches');
  expect(inARow(['4 pitches', '2 preparations'])).toBe('4 pitches and 2 preparations');
  expect(inARow(['4 pitches', '2 preparations', '1 rewrite'])).toBe(
    '4 pitches, 2 preparations and 1 rewrite',
  );
});
