import { describe, expect, it } from 'vitest';
import type { ResumeSource } from '@/modules/resumes';
import { forEveryone, namesOf } from './everyone';

const resume = (change: Partial<ResumeSource> = {}): ResumeSource => ({
  fullName: 'Asha Sample',
  headline: 'Senior Product Manager',
  location: 'Bengaluru',
  summary: 'Six years in payments. Cut drop-off from 31% to 22%.',
  experience: [
    {
      company: 'Lantern Labs',
      title: 'Senior Product Manager',
      location: null,
      startYear: 2022,
      startMonth: 1,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      highlights: ['Led a team of 6.', 'Moved checkout to a new provider.'],
    },
  ],
  education: [],
  skills: ['SQL', 'Pricing'],
  ...change,
});

describe('a resume that everybody may read', () => {
  it('knows a company by its shorter names too', () => {
    expect(namesOf('Lantern Labs Private Limited')).toEqual([
      'Lantern Labs Private Limited',
      'Lantern Labs Private',
      'Lantern Labs',
      'Lantern',
    ]);
  });

  it('is the same resume when nothing names the company', () => {
    expect(forEveryone(resume(), 'Harbourline Foods')).toEqual({ resume: resume(), leftOut: [] });
  });

  it('leaves out every line and sentence that names it, and nothing else', () => {
    const made = resume({
      headline: 'Product Manager for Harbourline Foods',
      summary: 'Six years in payments. I want to build the first order at harbourline foods. Calm.',
      experience: [
        {
          ...resume().experience[0]!,
          highlights: ['Led a team of 6.', 'Ran a test with Harbourline-Foods stores.'],
        },
      ],
    });
    const { resume: open, leftOut } = forEveryone(made, 'Harbourline Foods Pvt. Ltd.');
    expect(leftOut).toHaveLength(3);
    expect(JSON.stringify(open)).not.toMatch(/harbourline/i);
    expect(open.headline).toBeNull();
    expect(open.summary).toBe('Six years in payments. Calm.');
    expect(open.experience[0]!.highlights).toEqual(['Led a team of 6.']);
  });

  it('does not take an ordinary word for a company of one word', () => {
    const lines = [
      'Reached a target of 22%.',
      'Sold to Target in two cities.',
      'Wrote for target.com.',
    ];
    const made = resume({ experience: [{ ...resume().experience[0]!, highlights: lines }] });
    expect(forEveryone(made, 'Target').resume.experience[0]!.highlights).toEqual([lines[0]]);
  });

  it('keeps where they worked, and their skills', () => {
    const { resume: open } = forEveryone(resume({ skills: ['Lantern'] }), 'Lantern Labs');
    expect(open.experience[0]!.company).toBe('Lantern Labs');
    expect(open.skills).toEqual(['Lantern']);
  });
});
