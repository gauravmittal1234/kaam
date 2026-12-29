import { describe, expect, it } from 'vitest';
import { sharedJobId, signInPathFrom } from './shared-job';

describe('a job somebody shared', () => {
  it('is kept through sign-in', () => {
    expect(signInPathFrom('/matches/42')).toBe('/sign-in?job=42');
    expect(signInPathFrom('/matches/42/')).toBe('/sign-in?job=42');
  });
  it('is only ever a number, so nothing else can be gone back to', () => {
    for (const path of [
      null,
      '/',
      '/matches',
      '/matches/0',
      '/matches/42/edit',
      '/matches/42abc',
      '/matches/99999999999',
      '//evil.example/matches/42',
      'https://evil.example/matches/42',
      '/matches/../hiring',
    ]) {
      expect(signInPathFrom(path), String(path)).toBe('/sign-in');
    }
    for (const value of [null, 42, '', '042', '-1', '1e3', '4 2', '2147483648', ['42']]) {
      expect(sharedJobId(value), String(value)).toBeNull();
    }
    expect(sharedJobId('2147483647')).toBe(2_147_483_647);
  });
});
