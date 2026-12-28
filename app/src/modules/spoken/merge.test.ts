import { describe, expect, it } from 'vitest';
import type { ProfileInput } from '@/modules/profile';
import { addConfirmed, isSameCompany, isSameLine, matchJob, type KnownJob } from './merge';
import type { Confirmed } from './types';

const PROFILE = {
  fullName: 'Asha Rao',
  headline: 'Store Manager',
  location: null,
  summary: 'Runs busy shops.',
  experience: [
    {
      ref: 'exp-100',
      company: 'Lotus Foods Pvt Ltd',
      title: 'Store Manager',
      startYear: 2021,
      startMonth: 6,
      isCurrent: true,
      highlights: [{ ref: 'hl-100', text: 'Opened two shops' }],
    },
  ],
  education: [],
  skills: [{ ref: 'skill-100', name: 'Excel' }],
} as unknown as ProfileInput;
const NOTHING: Confirmed = {
  seenAt: null,
  fullName: '',
  headline: null,
  location: null,
  next: null,
  jobs: [],
  studies: [],
  skills: [],
};
const JOB: Confirmed['jobs'][number] = {
  into: null,
  company: 'Bluebird Retail',
  title: 'Cashier',
  location: null,
  startYear: 2018,
  startMonth: null,
  endYear: 2021,
  endMonth: null,
  isCurrent: false,
  lines: ['Ran the till'],
};
const KNOWN: KnownJob[] = [
  { id: 100, company: 'Lotus Foods Pvt Ltd', title: 'Store Manager', lines: [], isCurrent: true },
];

it('knows a company and a line said another way', () => {
  expect(isSameCompany('Lotus Foods Pvt Ltd', 'lotus foods')).toBe(true);
  expect(isSameCompany('Lotus Foods', 'Lotus Bank')).toBe(false);
  expect(isSameLine('Opened two shops in Pune', 'Opened two shops in Pune.')).toBe(true);
  expect(isSameLine('Cut waste by 10%', 'Cut waste by 20%')).toBe(false);
});

it('finds the job that was meant, and takes another title for another job', () => {
  const at = (company: string | null, title: string | null, isCurrent = false) =>
    matchJob({ company, title, isCurrent }, KNOWN)?.id ?? null;
  expect(at('Lotus Foods', 'store manager')).toBe(100);
  expect(at('Lotus Foods', null)).toBe(100);
  expect(at('Lotus Foods', 'Cashier')).toBeNull();
  expect(at(null, 'Store Manager', true)).toBe(100);
  expect(at(null, 'Store Manager')).toBeNull();
});

describe('addConfirmed', () => {
  it('only adds: what is there keeps its words, its place and its reference', () => {
    const merged = addConfirmed(PROFILE, {
      ...NOTHING,
      headline: 'Area Manager',
      location: 'Pune',
      next: 'Looking for an area manager job.',
      jobs: [JOB, { ...JOB, into: 100, lines: ['Trained 12 people', 'Opened two shops'] }],
      skills: ['excel', 'Tally'],
    });
    expect(merged.headline).toBe('Store Manager');
    expect(merged.location).toBe('Pune');
    expect(merged.summary).toBe('Runs busy shops. Looking for an area manager job.');
    expect(merged.experience?.map((job) => job.company)).toEqual([
      'Lotus Foods Pvt Ltd',
      'Bluebird Retail',
    ]);
    expect(merged.experience?.[0]?.highlights).toEqual([
      { ref: 'hl-100', text: 'Opened two shops' },
      { text: 'Trained 12 people' },
    ]);
    expect(merged.skills).toEqual([{ ref: 'skill-100', name: 'Excel' }, { name: 'Tally' }]);
    expect(PROFILE.experience?.[0]?.highlights).toHaveLength(1);
  });
  it('makes a first profile, and refuses a job that is not there', () => {
    expect(addConfirmed(null, { ...NOTHING, fullName: 'Asha Rao', jobs: [JOB] })).toMatchObject({
      fullName: 'Asha Rao',
      experience: [{ company: 'Bluebird Retail', highlights: [{ text: 'Ran the till' }] }],
    });
    expect(() => addConfirmed(PROFILE, { ...NOTHING, jobs: [{ ...JOB, into: 999 }] })).toThrow(
      RangeError,
    );
  });
});
