import { describe, expect, it } from 'vitest';
import { lengthOf, listChecks, period, type FormState } from './review';

const full: FormState = {
  fullName: 'Asha Sample',
  headline: 'Product Manager',
  location: 'Pune',
  experience: [
    {
      uid: 'e0',
      ref: 'exp-0',
      company: 'Lantern Labs',
      title: 'Product Manager',
      startYear: '2022',
      endYear: '',
      isCurrent: true,
      highlights: [{ ref: 'hl-0-0', text: 'Cut drop-off.' }],
    },
  ],
  education: [{ uid: 'd0', ref: 'edu-0', institution: 'Example Institute' }],
  skills: [{ ref: 'skill-0', name: 'SQL' }],
};
const found = {
  fullName: 'Asha Sample',
  headline: 'Product Manager',
  location: 'Pune',
  'exp-0': 'Lantern Labs, 2022',
  'hl-0-0': 'Cut drop-off.',
  'edu-0': 'Example Institute',
  'skill-0': 'SQL',
};
const none = new Set<string>();

describe('listChecks', () => {
  it('has nothing to say when every line is there and was found in the resume', () => {
    expect(listChecks(full, found, none)).toEqual([]);
  });

  it('puts what is missing before what was not found', () => {
    const checks = listChecks(
      { ...full, headline: '', education: [] },
      { ...found, 'exp-0': null },
      none,
    );
    expect(checks.map((check) => check.kind)).toEqual(['missing', 'missing', 'unsure']);
    expect(checks[0]?.text).toContain('headline');
    expect(checks[2]?.text).toContain('Lantern Labs');
  });

  it('asks for the dates a job lacks, and opens that job', () => {
    const [job] = full.experience;
    const past = { ...job!, startYear: '', isCurrent: false };
    const checks = listChecks({ ...full, experience: [past] }, found, none);
    expect(checks.map((check) => check.text)).toEqual([
      'Lantern Labs has no start year',
      'Lantern Labs has no end year',
    ]);
    expect(checks.every((check) => check.entry === 'e0')).toBe(true);
  });

  it('drops a line once the person says it is right, and never one that is missing', () => {
    const sources = { ...found, 'hl-0-0': null, 'skill-0': null };
    expect(listChecks(full, sources, none)).toHaveLength(2);
    expect(listChecks(full, sources, new Set(['hl-0-0', 'skill-0']))).toEqual([]);
    expect(listChecks({ ...full, headline: '' }, found, new Set(['headline']))).toHaveLength(1);
  });

  it('says nothing about lines the person added', () => {
    const own = { ref: null, text: 'Typed by hand.' };
    const [job] = full.experience;
    expect(
      listChecks({ ...full, experience: [{ ...job!, highlights: [own] }] }, found, none),
    ).toEqual([]);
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
