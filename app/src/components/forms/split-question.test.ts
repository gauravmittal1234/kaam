import { expect, it } from 'vitest';
import { splitQuestion } from './split-question';

it('makes the first question the title', () => {
  expect(splitQuestion('Discard it? You cannot get it back. Sure?')).toEqual({
    title: 'Discard it?',
    rest: 'You cannot get it back. Sure?',
  });
  expect(splitQuestion('Leave Example Co?')).toEqual({ title: 'Leave Example Co?', rest: null });
});

it('keeps every word when it does not begin with a question', () => {
  const question = 'The page goes. Take it down?';
  expect(splitQuestion(question)).toEqual({ title: null, rest: question });
});
