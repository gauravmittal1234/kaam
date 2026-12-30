import { describe, expect, it } from 'vitest';
import { nextSlim } from './slim';

const at = { now: 'away', isInPlace: false, by: 0, isInUse: false } as const;

describe('the bar that comes back', () => {
  it('rests in its own place, whichever way the page goes', () => {
    expect(nextSlim({ ...at, isInPlace: true, by: -80 })).toBe('rest');
    expect(nextSlim({ ...at, isInPlace: true, by: 80, isInUse: true })).toBe('rest');
  });
  it('leaves while reading on, and comes back at the first turn up', () => {
    expect(nextSlim({ ...at, now: 'rest', by: 40 })).toBe('away');
    expect(nextSlim({ ...at, by: -40 })).toBe('shown');
    expect(nextSlim({ ...at, now: 'shown', by: 40 })).toBe('away');
  });
  it('does not flicker for a movement too small to mean anything', () => {
    expect(nextSlim({ ...at, by: -3 })).toBe('away');
    expect(nextSlim({ ...at, now: 'shown', by: 3 })).toBe('shown');
    expect(nextSlim({ ...at, now: 'rest', by: 2 })).toBe('away');
  });
  it('stays while something of it is open', () => {
    expect(nextSlim({ ...at, now: 'shown', by: 200, isInUse: true })).toBe('shown');
  });
});
