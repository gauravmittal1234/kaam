import { describe, expect, it } from 'vitest';
import { kindOfWorkText, workKindOf } from './engagement';

const kind = (job: Partial<Parameters<typeof workKindOf>[0]>) =>
  workKindOf({
    title: 'Product Manager',
    employmentType: null,
    engagement: null,
    payInterval: null,
    ...job,
  });

describe('the kind of work pay belongs to', () => {
  it.each([
    { engagement: 'full_time' as const },
    { employmentType: 'Full-time' },
    // Nothing says otherwise, and pay is by the year or not given.
    { payInterval: 'year' as const },
    {},
    // Words that only look like short work.
    { title: 'Contract Manager' },
    { title: 'Product Manager, Internal Tools' },
    { title: 'Product Manager, International' },
    { title: 'Manager, Contract Lifecycle Management' },
  ])('is full time for %j', (job) => {
    expect(kind(job)).toBe('full_time');
  });

  it.each([
    { title: 'Product Manager (Part-time)' },
    { title: 'Part time Product Manager', engagement: 'full_time' as const },
    { title: 'Product Manager Intern' },
    { title: 'Product Manager (Contract)', engagement: 'full_time' as const },
    { title: 'Product Manager - 6 month contract' },
    { title: 'Product Manager, 12 months' },
    { title: 'Product Manager, maternity cover' },
    { title: 'Fixed-term Product Manager' },
    { employmentType: 'Fixed-term' },
    { employmentType: 'Fixed Term (12 months)' },
    { employmentType: 'Temporary' },
    { employmentType: 'Part-time' },
    { employmentType: 'Internship' },
    { employmentType: 'Seasonal' },
    { title: 'Designer (Part-time)', engagement: 'contract' as const },
  ])('is neither full time nor a plain contract for %j', (job) => {
    expect(kind(job)).toBe('other');
  });

  it('is what the posting states for a contract or a project', () => {
    expect(kind({ engagement: 'contract', employmentType: 'Fixed-term' })).toBe('contract');
    expect(kind({ engagement: 'project' })).toBe('project');
  });

  it.each(['month', 'day'] as const)(
    'is not known when nothing is said and pay is by the %s',
    (payInterval) => {
      expect(kind({ payInterval })).toBeNull();
    },
  );
});

it('says the kind of work in one spelling, whatever the posting wrote', () => {
  const says = (
    employmentType: string | null,
    engagement: 'full_time' | 'contract' | null = null,
  ) => kindOfWorkText({ employmentType, engagement, contractMonths: engagement ? 3 : null });
  expect(says('Full-time', 'full_time')).toBe('Full time');
  expect(says('Full-time')).toBe('Full time');
  expect(says(null, 'full_time')).toBe('Full time');
  expect(says('Contract', 'contract')).toBe('Contract for 3 months');
  expect(says('Part-time')).toBe('Part-time');
  expect(says(null)).toBeNull();
});
