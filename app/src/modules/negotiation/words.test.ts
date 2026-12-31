import { expect, it } from 'vitest';
import { composeCounter, plainAsk } from './words';

const ASKS = { fixedYearly: 5_200_000, joiningBonus: null, rate: null, reasons: '' };

it('asks in the plainest words, with only what was chosen', () => {
  expect(plainAsk({ ratePeriod: null, currency: 'INR' }, ASKS, null)).toBe(
    'Thank you for the offer. I am interested in the role. Would you consider fixed pay of ₹52 lakh a year? I am happy to talk it through.',
  );
  expect(
    plainAsk(
      { ratePeriod: 'month', currency: 'INR' },
      { fixedYearly: null, joiningBonus: null, rate: 250_000, reasons: 'led two launches' },
      'Similar roles state more.',
    ),
  ).toContain('a rate of ₹2.5 lakh a month? Similar roles state more. Led two launches.');
});

it('is a whole message, signed', () => {
  expect(
    composeCounter(plainAsk({ ratePeriod: null, currency: 'INR' }, ASKS, null), [], 'Asha Sample'),
  ).toMatch(/^Hello,\n\nThank you[\s\S]*Thank you,\nAsha Sample$/);
});
