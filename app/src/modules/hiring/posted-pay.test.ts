import { describe, expect, it } from 'vitest';
import { payProblem, payReadBack, readPay } from './posted-pay';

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
});
