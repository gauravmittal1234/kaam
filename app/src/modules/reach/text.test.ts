import { describe, expect, it } from 'vitest';
import { moneyInWords } from '@/lib/rupees';
import { closedLineIn, holds, payIn, readPay, splitPlaces, withBullets } from './text';

describe('readPay', () => {
  it.each([
    ['18 to 25 LPA', 1_800_000, 2_500_000, 'INR', 'year'],
    ['18-25 LPA', 1_800_000, 2_500_000, 'INR', 'year'],
    ['₹18,00,000 - ₹25,00,000 per annum', 1_800_000, 2_500_000, 'INR', 'year'],
    ['CTC: 12.5 lakhs', 1_250_000, 1_250_000, 'INR', 'year'],
    ['Rs. 40,000 per month', 40_000, 40_000, 'INR', 'month'],
    ['₹25k-30k/month', 25_000, 30_000, 'INR', 'month'],
    ['INR 25000 pm', 25_000, 25_000, 'INR', 'month'],
    ['up to ₹1.2 crore a year', null, 12_000_000, 'INR', 'year'],
    ['From ₹30 lakh a year', 3_000_000, null, 'INR', 'year'],
    ['₹1500 a day', 1500, 1500, 'INR', 'day'],
    ['$120,000 - $150,000 a year', 120_000, 150_000, 'USD', 'year'],
    ['₹50,000', 50_000, 50_000, 'INR', 'unstated'],
    ['AED 25,000 a month', 25_000, 25_000, 'AED', 'month'],
    ['aed 20k to 25k per month', 20_000, 25_000, 'AED', 'month'],
    ['25,000 AED per month', 25_000, 25_000, 'AED', 'month'],
    ['20,000 - 25,000 AED per month', 20_000, 25_000, 'AED', 'month'],
    ['S$8,000 a month', 8_000, 8_000, 'SGD', 'month'],
    ['US$120k a year', 120_000, 120_000, 'USD', 'year'],
    ['£80,000 to £95,000', 80_000, 95_000, 'GBP', 'unstated'],
    ['50000 per month', 50_000, 50_000, 'INR', 'month'],
  ])('reads "%s"', (text, min, max, currency, interval) => {
    expect(readPay(text)).toEqual({ min, max, currency, interval });
  });
  it('does not make pay out of a bare number or words', () => {
    for (const text of [
      '5-8 years',
      'Best in industry',
      '',
      '25 to 18 LPA',
      '2026',
      '5 days a week',
      '40 per hour',
    ]) {
      expect(readPay(text)).toBeNull();
    }
  });
  it('reads back what Rolish itself writes for a board’s pay', () => {
    for (const pay of [
      { min: 4_500_000, max: 6_000_000, currency: 'INR', interval: 'year' as const },
      { min: 120_000, max: 150_000, currency: 'USD', interval: 'year' as const },
      { min: null, max: 90_000, currency: 'INR', interval: 'month' as const },
      { min: 4_512_345, max: 6_000_000, currency: 'INR', interval: 'year' as const },
    ]) {
      expect(readPay(moneyInWords(pay))).toEqual(pay);
    }
  });
});

describe('payIn', () => {
  it('takes the figure the posting gives for pay, as written', () => {
    expect(payIn('We raised ₹40 crore.\nSalary: ₹18-25 LPA + ESOPs\nApply now')).toBe('₹18-25 LPA');
    expect(payIn('स्थान: पुणे\nवेतन: ₹30,000 per month')).toBe('₹30,000 per month');
  });
  it('reads other currencies by their code, and only with a period', () => {
    expect(payIn('Salary: AED 25,000 per month')).toBe('AED 25,000 per month');
    expect(payIn('Pay depends on your CAD 2020 skills, 50000 per month parts made')).toBeNull();
  });
  it('leaves money that is not pay', () => {
    expect(payIn('We raised $12 million and process ₹900 crore a year.')).toBeNull();
    expect(payIn('Registration fee ₹500')).toBeNull();
  });
});

it('finds a value only where the text really holds it', () => {
  expect(holds('Title:  Product\nDesigner', 'product designer')).toBe(true);
  expect(holds('Designer', 'Senior Designer')).toBe(false);
  expect(holds('Anything', '')).toBe(false);
});

it('finds the line that says a job is closed', () => {
  expect(closedLineIn('Hello. This job is no longer accepting applications. Bye.')).toBe(
    'This job is no longer accepting applications.',
  );
  expect(closedLineIn('The position has been filled')).toBe('The position has been filled');
  expect(closedLineIn('Applications close on 5 January.')).toBeNull();
});

it('splits several cities and keeps one place whole', () => {
  expect(splitPlaces('Pune, Mumbai / Delhi')).toEqual(['Pune', 'Mumbai', 'Delhi']);
  expect(splitPlaces('Bengaluru, India')).toEqual(['Bengaluru, India']);
  expect(splitPlaces('Pune, pune')).toEqual(['Pune']);
  expect(splitPlaces('  ')).toEqual([]);
});

it('withBullets turns typed lists into bullets and leaves the rest', () => {
  expect(withBullets('Do:\n- Own checkout\n  * Run tests\n✅ SQL\n-5 degrees\n18-25 LPA')).toBe(
    'Do:\n• Own checkout\n• Run tests\n• SQL\n-5 degrees\n18-25 LPA',
  );
});
