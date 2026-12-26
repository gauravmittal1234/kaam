import { describe, expect, it } from 'vitest';
import { detectEngagement } from './engagement';

const detect = (title: string, employmentType: string | null = null) =>
  detectEngagement({ title, employmentType });

describe('detectEngagement', () => {
  it.each([
    ['Product Designer', 'Full-time', 'full_time', null],
    ['Product Designer', 'Contract', 'contract', null],
    ['Product Designer (Contract)', null, 'contract', null],
    // The title is about the job itself; "Full-time" there is about the hours.
    ['Product Designer (Contract)', 'Full-time', 'contract', null],
    ['Product Designer - 6 month contract', null, 'contract', 6],
    ['Product Designer, Contract for 3 months', null, 'contract', 3],
    ['Product Designer [12-month fixed-term contract]', null, 'contract', 12],
    ['Video Editor | Freelance', null, 'contract', null],
    ['Video Editor (one-off project)', null, 'project', null],
  ])('%s, %s: %s', (title, type, engagement, contractMonths) => {
    expect(detect(title, type)).toEqual({ engagement, contractMonths });
  });

  it.each([
    ['Contract Manager', null],
    ['Senior Manager, Contracts', null],
    ['Contract Lifecycle Analyst (Legal)', null],
    ['Freelance Partnerships Manager', null],
    ['Project Manager', null],
    ['Engineer (Smart Contracts)', null],
    ['Product Designer', null],
    ['Product Designer', 'Part-time'],
    ['Product Designer', 'Internship'],
    ['Product Designer', 'Temporary'],
  ])('does not guess: %s, %s', (title, type) => {
    expect(detect(title, type)).toEqual({ engagement: null, contractMonths: null });
  });

  it('drops a length no contract has, and keeps what a hiring user stated', () => {
    expect(detect('Designer (99 month contract)')).toEqual({
      engagement: 'contract',
      contractMonths: null,
    });
    expect(
      detectEngagement({
        title: 'Designer (Contract)',
        employmentType: null,
        engagement: 'project',
        contractMonths: null,
      }),
    ).toEqual({ engagement: 'project', contractMonths: null });
  });
});
