import { expect, it } from 'vitest';
import { currenciesIn, currencyOf, parseAmount } from './currencies';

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
  expect(currenciesIn('Join on 2 March')).toEqual([]);
});

it('reads a plain amount', () => {
  expect(['150,000', '$150k', ' 25000 ', '', 'lots', '1.5', '-4'].map(parseAmount)).toEqual([
    150_000,
    150_000,
    25_000,
    null,
    Number.NaN,
    Number.NaN,
    Number.NaN,
  ]);
});
