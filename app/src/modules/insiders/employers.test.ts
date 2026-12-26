import { describe, expect, it } from 'vitest';
import { isExcludedEmployer } from './employers';

describe('employers whose people cannot be insiders', () => {
  it.each([
    ['something.gov.in', 'A ministry'],
    ['mail.nic.in', 'An office'],
    ['army.mil.in', 'A service'],
    ['sbi.co.in', 'A bank'],
    ['mail.ongc.co.in', 'A company'],
    ['rbi.org.in', 'A regulator'],
    ['example.gov', 'A foreign office'],
    ['records.example', 'State Bank of Example'],
    ['records.example', 'Example Municipal Corporation'],
    ['records.example', 'Ministry of Examples'],
  ])('refuses %s (%s)', (domain, name) => {
    expect(isExcludedEmployer({ domain, name })).toBe(true);
  });

  it.each([
    ['tidewater.example', 'Tidewater Pay (fictional)'],
    ['notsbi.co.in', 'Notsbi'],
    ['govtech.example', 'Govtech Startup'],
    ['saffron.example', 'Saffron Health'],
  ])('allows %s (%s)', (domain, name) => {
    expect(isExcludedEmployer({ domain, name })).toBe(false);
  });
});
