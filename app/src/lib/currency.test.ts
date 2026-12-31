import { describe, expect, it } from 'vitest';
import { CURRENCIES, currencyName, currencyOf } from './currency';

describe('the currency of a place', () => {
  it.each([
    ['IN', 'INR'],
    ['AE', 'AED'],
    ['DE', 'EUR'],
    ['US', 'USD'],
    ['UZ', null],
  ])('%s: %s', (country, code) => expect(currencyOf(country)).toBe(code));

  it('offers each once, rupees first, by name', () => {
    expect(CURRENCIES[0]).toBe('INR');
    expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length);
    expect(CURRENCIES.map(currencyName).filter((name) => /^[A-Z]{3}$/.test(name))).toEqual([]);
  });
});
