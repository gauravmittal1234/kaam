import { describe, expect, it } from 'vitest';
import { withTyped } from './TagInput';

describe('what stands in the box and was not added', () => {
  it('is taken as an entry, several at once with commas', () => {
    expect(withTyped([], ' Operations Analyst ', 10)).toEqual(['Operations Analyst']);
    expect(withTyped(['Pune'], 'Mumbai, pune,, Chennai', 10)).toEqual([
      'Pune',
      'Mumbai',
      'Chennai',
    ]);
  });

  it('adds nothing for an empty box, a repeat, or a full list', () => {
    const values = ['Pune', 'Mumbai'];
    expect(withTyped(values, '  ', 10)).toBe(values);
    expect(withTyped(values, 'MUMBAI', 10)).toBe(values);
    expect(withTyped(values, 'Chennai', 2)).toBe(values);
  });

  it('keeps an entry to its length', () => {
    expect(withTyped([], 'x'.repeat(300), 10)[0]).toHaveLength(120);
  });
});
