import { expect, it } from 'vitest';
import { readLetter } from './read-letter';

it('reads the figures that say what they are', () => {
  expect(
    readLetter(
      'Fixed pay: ₹42,00,000 per annum\nVariable pay up to 6 LPA\nJoining bonus of Rs. 2.5 lakh',
    ),
  ).toEqual({ fixedYearly: 4_200_000, variableYearly: 600_000, joiningBonus: 250_000 });
  expect(readLetter('Base salary INR 1.2 crore, sign-on bonus ₹5,00,000')).toEqual({
    fixedYearly: 12_000_000,
    joiningBonus: 500_000,
  });
});

it('leaves out a total, a share and a monthly figure', () => {
  expect(readLetter('Total CTC of ₹55 lakh')).toEqual({});
  expect(readLetter('Variable pay: 15% of fixed')).toEqual({});
  expect(readLetter('Fixed pay ₹2,00,000 a month')).toEqual({});
  expect(readLetter('Fixed, see clause 4')).toEqual({});
});
