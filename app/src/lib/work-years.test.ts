import { describe, expect, it } from 'vitest';
import { experienceYears } from './work-years';

const NOW = new Date('2026-12-30T06:00:00Z');
const job = (
  title: string,
  [startYear, startMonth]: [number | null, number | null],
  end: [number | null, number | null] | 'now',
) => ({
  title,
  startYear,
  startMonth,
  endYear: end === 'now' ? null : end[0],
  endMonth: end === 'now' ? null : end[1],
  isCurrent: end === 'now',
});
const years = (
  experience: ReturnType<typeof job>[],
  graduated: (number | null)[] = [],
): number | null =>
  experienceYears({ experience, education: graduated.map((endYear) => ({ endYear })) }, NOW);

describe('experienceYears', () => {
  it('adds the jobs up, and counts months that overlap once', () => {
    expect(years([job('Analyst', [2020, 1], [2022, 12]), job('Manager', [2023, 1], 'now')])).toBe(
      7,
    );
    expect(
      years([job('Analyst', [2020, 1], [2023, 12]), job('Adviser', [2021, 1], [2024, 12])]),
    ).toBe(5);
  });

  it('leaves internships out, and keeps trainees who had a job', () => {
    expect(years([job('Product Intern', [2022, 1], [2023, 12]), job('PM', [2025, 1], 'now')])).toBe(
      2,
    );
    expect(years([job('Graduate Engineer Trainee', [2025, 1], 'now')])).toBe(2);
    expect(years([job('Internal Auditor', [2024, 1], 'now')])).toBe(3);
  });

  it('does not know when a date is missing', () => {
    expect(years([job('PM', [null, null], 'now')])).toBeNull();
    expect(years([job('PM', [2019, 1], [null, null])])).toBeNull();
    expect(
      years([job('PM', [2019, 1], 'now'), job('Analyst', [null, null], [null, null])]),
    ).toBeNull();
    // A recent degree does not make a job without dates disappear.
    expect(years([job('PM', [null, null], 'now')], [2026])).toBeNull();
  });

  it('knows somebody new to work only from what the profile shows', () => {
    expect(years([], [2027])).toBe(0);
    expect(years([], [2025])).toBe(0);
    expect(years([job('Data Science Intern', [2026, 5], [2026, 7])])).toBe(0);
    expect(years([job('Software Engineer', [2026, 7], 'now')])).toBe(0);
    expect(years([job('Software Engineer', [2027, 2], 'now')], [2027])).toBe(0);
    expect(years([], [2015])).toBeNull();
    expect(years([], [null])).toBeNull();
    expect(years([])).toBeNull();
    expect(years([job('Intern', [null, null], [null, null])])).toBeNull();
  });
});
