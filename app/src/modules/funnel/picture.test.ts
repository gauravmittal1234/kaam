import { describe, expect, it } from 'vitest';
import { pictureShape, pictureWords } from './picture';

const facts = {
  counts: { applied: 24, replied: 6, interview: 2, offer: 0 },
  streak: 3,
  today: '2026-12-29',
  name: null,
};

describe('the picture of a search', () => {
  it('says the counts, the day and the run of weeks', () => {
    expect(pictureWords(facts)).toMatchObject({
      top: 'My job search',
      title: '24 pitches sent',
      run: '3 weeks in a row',
      day: '29 December 2026',
      alt: 'My job search, 29 December 2026: Sent 24, Heard back 6, Interview 2, Offer 0. 3 weeks in a row. Rolish.',
    });
    expect(pictureWords(facts).steps.map((step) => step.count)).toEqual([24, 6, 2, 0]);
  });

  it('has a name only when one is handed in', () => {
    expect(pictureWords({ ...facts, name: '  Asha   Sample ' }).top).toBe(
      'Asha Sample’s job search',
    );
    expect(pictureWords({ ...facts, name: ' ' }).top).toBe('My job search');
  });

  it('says one of a thing as one, and an offer first', () => {
    const one = { applied: 1, replied: 1, interview: 1, offer: 1 };
    expect(pictureWords({ ...facts, streak: 1, counts: one })).toMatchObject({
      title: '1 pitch, 1 offer',
      run: null,
    });
  });

  it('is widest at what was sent and never wider after', () => {
    const shape = pictureShape(facts.counts);
    expect(shape[0]).toBe(1);
    expect(shape[3]).toBe(0);
    expect(shape.toSorted((a, b) => b - a)).toEqual(shape);
  });
});
