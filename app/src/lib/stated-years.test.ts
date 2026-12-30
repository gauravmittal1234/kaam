import { describe, expect, it } from 'vitest';
import { statedYears as onWebResume } from '@/modules/resumes/web-resume/read';
import { statedYears, statedYearsNumber } from './stated-years';

describe('the years somebody wrote themself', () => {
  it.each([
    [['Product manager with 7+ years of experience in payments'], '7+ years', 7],
    [['Senior product manager with 6 years in payments and checkout'], '6 years', 6],
    [[null, 'Over 8 years in retail.'], 'over 8 years', 8],
    [['Eight years in payments'], 'eight years', 8],
    [['4.5 years of sales experience'], '4.5 years', 4],
    [['Grew sales in the last 3 years in Pune'], null, null],
    [['Cut costs by 30%'], null, null],
  ])('reads %j as %s', (texts, said, number) => {
    expect(statedYears(texts)).toBe(said);
    // The web resume and a form never say different things.
    expect(onWebResume(texts)).toBe(said);
    expect(statedYearsNumber(texts)).toBe(number);
  });
});
