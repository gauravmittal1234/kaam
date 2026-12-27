import { describe, expect, it } from 'vitest';
import { countdown } from './countdown';

describe('countdown', () => {
  // 11 pm on 1 March in India.
  const now = new Date('2027-03-01T17:30:00Z');
  it.each([
    ['2027-03-01T18:00:00Z', 'Today'],
    ['2027-03-01T10:00:00Z', 'Done'],
    ['2027-03-01T19:00:00Z', 'Tomorrow'],
    ['2027-03-04T05:00:00Z', 'In 3 days'],
    ['2027-02-20T05:00:00Z', 'Done'],
  ])('%s', (at, said) => {
    expect(countdown(new Date(at), now)).toBe(said);
  });
});
