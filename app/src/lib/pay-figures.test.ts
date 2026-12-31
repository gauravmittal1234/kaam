import { describe, expect, it } from 'vitest';
import {
  outsidePosted,
  payProblem,
  payReadBack,
  readPay,
  widePay,
  yearlyInWords,
} from './pay-figures';

describe('pay typed for a role', () => {
  it('reads a year in lakh and everything else in rupees', () => {
    expect(readPay('year', '42')).toBe(4_200_000);
    expect(readPay('month', '1,50,000')).toBe(150_000);
    expect(readPay('day', '9000')).toBe(9_000);
    expect(readPay('project', '')).toBeNull();
    expect(payReadBack('year', '42')).toBe('₹42,00,000 a year');
    expect(payReadBack('day', '9000')).toBe('₹9,000 a day');
    expect(payReadBack('year', 'lots')).toBe('In ₹ lakh, like 42');
  });

  it('says in plain words what is wrong', () => {
    expect(payProblem('year', readPay('year', '42.5'))).toBeNull();
    expect(payProblem('year', null)).toBeNull();
    // Rupees typed where lakh are asked for.
    expect(payProblem('year', readPay('year', '4200000'))).toBe(
      'That is more than ₹10 crore a year. Enter pay in lakh: 42 means ₹42,00,000.',
    );
    expect(payProblem('year', readPay('year', 'lots'))).toMatch(/in lakh a year as a number/);
    expect(payProblem('year', 0)).toMatch(/as a number/);
    expect(payProblem('day', readPay('day', '9.5'))).toMatch(/whole rupees/);
    expect(payProblem('day', 4_200_000)).toMatch(/more than ₹10 lakh a day/);
  });

  it('refuses what nobody can be paid for a year, a month or a day', () => {
    // 48 typed as rupees was once sent as an offer of ₹48 a year.
    expect(payProblem('year', 48)).toMatch(/less than ₹1 lakh a year/);
    expect(payProblem('year', 99_999)).not.toBeNull();
    expect(payProblem('year', 100_000)).toBeNull();
    expect(payProblem('month', 90)).toMatch(/less than ₹5,000 a month.*whole rupees/);
    expect(payProblem('day', 2)).not.toBeNull();
    expect(payProblem('project', 15)).not.toBeNull();
  });

  it('says a year in words and by the month', () => {
    expect(yearlyInWords(4_850_000)).toBe(
      'Forty-eight lakh fifty thousand rupees a year. About ₹4,04,167 a month.',
    );
    expect(yearlyInWords(12_000_000)).toBe(
      'One crore twenty lakh rupees a year. About ₹10,00,000 a month.',
    );
  });

  it('knows when a figure is outside what was posted', () => {
    const posted = { low: 3_000_000, high: 4_500_000 };
    expect(outsidePosted(4_800_000, posted)).toBe('more');
    expect(outsidePosted(2_900_000, posted)).toBe('less');
    expect(outsidePosted(4_500_000, posted)).toBeNull();
    expect(outsidePosted(9_000_000, { low: 3_000_000, high: null })).toBeNull();
    expect(outsidePosted(9_000_000, null)).toBeNull();
  });
});

describe('pay in another currency', () => {
  it('is typed in full, never in lakh', () => {
    expect(readPay('year', 'AED 300,000', 'AED')).toBe(300_000);
    expect(readPay('year', '$90k', 'USD')).toBe(90_000);
    expect(readPay('year', '42.5', 'USD')).toBeNaN();
    expect(readPay('year', '', 'USD')).toBeNull();
    expect(payProblem('year', 300_000, 'AED')).toBeNull();
    expect(payProblem('year', 90, 'USD')).toMatch(/^That is US\$90 a year\. Enter it in full/);
    expect(payReadBack('year', '300000', 'AED')).toMatch(/^AED\s300,000 a year$/);
  });
});

describe('a very wide range', () => {
  it('is asked about, with the likely figure when a nought is too many', () => {
    expect(widePay(1_200_000, 18_000_000)).toEqual({ times: 15, likely: 1_800_000 });
    expect(widePay(600_000, 8_000_000)).toEqual({ times: 13.3, likely: 800_000 });
    expect(widePay(1_000_000, 3_000_000)).toEqual({ times: 3, likely: null });
  });
  it('is not when the range is ordinary, or half of it is not given', () => {
    expect(widePay(1_000_000, 2_500_000)).toBeNull();
    expect(widePay(null, 2_500_000)).toBeNull();
    expect(widePay(1_000_000, null)).toBeNull();
  });
});
