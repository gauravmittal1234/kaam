import { describe, expect, it } from 'vitest';
import { asSentences } from './own-words';

describe('the candidate’s reasons as sentences', () => {
  it.each([
    ['6 years in payments', '6 years in payments.'],
    [
      '- led two teams\n- i lose my bonus if I leave now',
      'Led two teams. I lose my bonus if I leave now.',
    ],
    ['I have run payments\nteams for 6 years.', 'I have run payments teams for 6 years.'],
    ['Done!  ', 'Done!'],
    ['iOS lead for 4 years', 'iOS lead for 4 years.'],
    ['  ', ''],
  ])('%j', (typed, sentences) => {
    expect(asSentences(typed)).toBe(sentences);
  });
});
