import { describe, expect, it } from 'vitest';
import {
  currenciesIn,
  currencyName,
  currencyOf,
  currencyOfCountry,
  PAY_CURRENCIES,
} from './currencies';
import { parseAmount } from './rupees';

it('knows a currency by its sign or its code', () => {
  expect(['US$', '$', 'S$', 'aed', '£', 'Rs.', undefined].map(currencyOf)).toEqual([
    'USD',
    'USD',
    'SGD',
    'AED',
    'GBP',
    'INR',
    'INR',
  ]);
  expect(currenciesIn('Base $150,000 and a bonus of 10,000 USD')).toEqual(['USD']);
  expect(currenciesIn('₹40 lakh or AED 25,000')).toEqual(['INR', 'AED']);
  expect(currenciesIn('Join on 2 March, says Ron 2')).toEqual([]);
});

it('reads a plain amount', () => {
  expect(
    ['150,000', '$150k', ' 25000 ', '', 'lots', '1.5', '-4'].map((typed) =>
      parseAmount(typed, 'USD'),
    ),
  ).toEqual([150_000, 150_000, 25_000, null, Number.NaN, Number.NaN, Number.NaN]);
});

describe('the currency of a place', () => {
  it.each([
    ['IN', 'INR'],
    ['AE', 'AED'],
    ['DE', 'EUR'],
    ['US', 'USD'],
    ['UZ', null],
  ])('%s: %s', (country, code) => expect(currencyOfCountry(country)).toBe(code));

  it('offers each once, rupees first, by name', () => {
    expect(PAY_CURRENCIES[0]).toBe('INR');
    expect(new Set(PAY_CURRENCIES).size).toBe(PAY_CURRENCIES.length);
    expect(PAY_CURRENCIES.map(currencyName).filter((name) => /^[A-Z]{3}$/.test(name))).toEqual([]);
  });
});
