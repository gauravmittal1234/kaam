import { describe, expect, it } from 'vitest';
import { lengthOf, listMissing, period, type FormState } from './review';

const full: FormState = {
  fullName: 'Asha Sample',
  headline: 'Product Manager',
  location: 'Pune',
  experience: [
    {
      uid: 'e0',
      company: 'Lantern Labs',
      title: 'Product Manager',
      startYear: '2022',
      endYear: '',
      isCurrent: true,
    },
  ],
  education: [{ uid: 'd0' }],
  skills: [{ name: 'SQL' }],
};
describe('listMissing', () => {
  it('has nothing to say when everything is there', () => {
    expect(listMissing(full)).toEqual([]);
  });

  it('names what the resume did not say, in the order of the profile', () => {
    expect(
      listMissing({ ...full, headline: '', education: [], skills: [] }).map((each) => each.key),
    ).toEqual(['headline', 'education', 'skills']);
  });

  it('asks for the dates a job lacks, and opens that job', () => {
    const [job] = full.experience;
    const missing = listMissing({
      ...full,
      experience: [{ ...job!, startYear: '', isCurrent: false }],
    });
    expect(missing.map((each) => each.text)).toEqual([
      'Lantern Labs has no start year',
      'Lantern Labs has no end year',
    ]);
    expect(missing.every((each) => each.entry === 'e0')).toBe(true);
  });
});

describe('period', () => {
  it('writes the dates that are known', () => {
    expect(period('Mar 2022', null, true)).toBe('Mar 2022 to now');
    expect(period('2014', '2018', false)).toBe('2014 to 2018');
    expect(period(null, '2018', false)).toBe('Until 2018');
    expect(period(null, null, false)).toBeNull();
  });
});

describe('lengthOf', () => {
  const now = new Date('2026-12-27T00:00:00Z');
  const entry = { startYear: 2022, startMonth: 1, endYear: null, endMonth: null, isCurrent: true };
  it('counts both the first and the last month', () => {
    expect(lengthOf(entry, now)).toBe('5 years');
    expect(
      lengthOf(
        { startYear: 2018, startMonth: 7, endYear: 2021, endMonth: 12, isCurrent: false },
        now,
      ),
    ).toBe('3 years 6 months');
    expect(
      lengthOf(
        { startYear: 2020, startMonth: 3, endYear: 2020, endMonth: 3, isCurrent: false },
        now,
      ),
    ).toBe('1 month');
  });
  it('is silent when a month is not known, or the dates do not add up', () => {
    expect(lengthOf({ ...entry, startMonth: null }, now)).toBeNull();
    expect(lengthOf({ ...entry, isCurrent: false }, now)).toBeNull();
    expect(lengthOf({ ...entry, startYear: 2030 }, now)).toBeNull();
  });
});
