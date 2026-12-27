import { describe, expect, it } from 'vitest';
import { sayResume } from './say-resume';

describe('sayResume', () => {
  it('says resume for CV everywhere but in a quote', () => {
    expect(
      sayResume({
        gaps: [{ text: 'Your CV shows no sales. The CV is short.', quote: 'Built the CV team' }],
        count: 2,
        none: null,
      }),
    ).toEqual({
      gaps: [
        { text: 'Your resume shows no sales. The resume is short.', quote: 'Built the CV team' },
      ],
      count: 2,
      none: null,
    });
  });

  it('leaves computer vision alone', () => {
    expect(sayResume('They hire for CV and NLP.')).toBe('They hire for CV and NLP.');
  });
});
