import { describe, expect, it } from 'vitest';
import type { ConfirmedProfile } from '@/modules/profile';
import {
  buildTailoredResume,
  guardResumeText,
  profileSourceText,
  renderProfileResume,
  resumeCheckLines,
} from './resume';

const item = { origin: 'resume' as const, sourceQuote: null };
export const PROFILE: ConfirmedProfile = {
  userId: 1,
  fullName: 'Asha Sample',
  headline: 'Senior Product Manager, payments and checkout',
  location: 'Bengaluru',
  summary: 'Product manager with 6 years in payments.',
  confirmedAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  resumeFileId: null,
  experience: [
    {
      ...item,
      id: 101,
      company: 'Lantern Labs (fictional)',
      title: 'Senior Product Manager',
      location: 'Bengaluru',
      startYear: 2022,
      startMonth: 1,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      highlights: [
        { ...item, id: 1, text: 'Cut checkout drop-off from 31% to 22% in two quarters.' },
        { ...item, id: 2, text: 'Led a team of 6 across design and engineering.' },
      ],
    },
    {
      ...item,
      id: 102,
      company: 'Paperboat Systems (fictional)',
      title: 'Product Analyst',
      location: 'Pune',
      startYear: 2018,
      startMonth: 7,
      endYear: 2021,
      endMonth: 12,
      isCurrent: false,
      highlights: [
        {
          ...item,
          id: 3,
          text: 'Built the weekly merchant health report used by 40 account managers.',
        },
      ],
    },
  ],
  education: [
    {
      ...item,
      id: 201,
      institution: 'Example Institute of Technology',
      degree: 'B.Tech',
      fieldOfStudy: 'Computer Science',
      startYear: 2014,
      endYear: 2018,
    },
  ],
  skills: [
    { ...item, id: 301, name: 'SQL' },
    { ...item, id: 302, name: 'Pricing' },
    { ...item, id: 303, name: 'User research' },
  ],
};

describe('buildTailoredResume', () => {
  it('re-orders jobs and skills, keeps reworded highlights, and renders employer, title and dates from the profile', () => {
    const { text, dropped } = buildTailoredResume(
      {
        headline: 'Senior Product Manager',
        summary: 'Product manager with 6 years in payments, focused on checkout.',
        experience: [
          {
            experienceId: 102,
            highlights: ['Built a weekly merchant health report for 40 account managers.'],
          },
          { experienceId: 101, highlights: ['Reduced checkout drop-off from 31% to 22%.'] },
        ],
        skills: ['pricing', 'SQL'],
      },
      PROFILE,
    );
    expect(dropped).toEqual([]);
    expect(text).toBe(
      [
        'Asha Sample',
        'Senior Product Manager · Bengaluru',
        '',
        'Summary',
        'Product manager with 6 years in payments, focused on checkout.',
        '',
        'Experience',
        'Product Analyst — Paperboat Systems (fictional) · Jul 2018 to Dec 2021 · Pune',
        '• Built a weekly merchant health report for 40 account managers.',
        'Senior Product Manager — Lantern Labs (fictional) · Jan 2022 to now · Bengaluru',
        '• Reduced checkout drop-off from 31% to 22%.',
        '',
        'Education',
        'B.Tech, Computer Science — Example Institute of Technology · 2014 to 2018',
        '',
        'Skills',
        'Pricing, SQL',
      ].join('\n'),
    );
    expect(guardResumeText(text, PROFILE)).toEqual([]);
  });

  it('drops what the profile does not hold: an unknown job, a new skill, a new number, a new title', () => {
    const { text, dropped } = buildTailoredResume(
      {
        headline: 'Vice President of Product',
        summary: 'Product leader with 12 years in payments.',
        experience: [
          { experienceId: 999, highlights: ['Ran everything.'] },
          { experienceId: 101, highlights: ['Cut drop-off by 45%.', 'Led a team of 6.'] },
        ],
        skills: ['Kubernetes', 'SQL'],
      },
      PROFILE,
    );
    expect(text).not.toMatch(/Vice President|12 years|45%|Kubernetes|Ran everything/);
    expect(text).toContain('Senior Product Manager, payments and checkout · Bengaluru');
    // The profile's own summary stands in for one that carried a new number.
    expect(text).toContain('Product manager with 6 years in payments.');
    expect(text).toContain('• Led a team of 6.');
    // A job the AI left out is still listed, with the profile's own words.
    expect(text).toContain(
      'Product Analyst — Paperboat Systems (fictional) · Jul 2018 to Dec 2021 · Pune',
    );
    expect(text).toContain(
      '• Built the weekly merchant health report used by 40 account managers.',
    );
    expect(text).toContain('\nSkills\nSQL');
    expect(dropped.length).toBe(5);
    expect(guardResumeText(text, PROFILE)).toEqual([]);
  });
});

describe('guardResumeText', () => {
  const base = renderProfileResume(PROFILE);

  it('accepts the profile rendered as it is', () => {
    expect(guardResumeText(base, PROFILE)).toEqual([]);
  });

  it.each([
    [
      'an added employer',
      'Experience\n',
      'Experience\nHead of Product — Globex (fictional) · Jan 2020 to Dec 2021\n',
    ],
    ['a changed title', 'Senior Product Manager — Lantern', 'Director of Product — Lantern'],
    ['a changed date', 'Jan 2022 to now', 'Jan 2019 to now'],
    ['a changed month', 'Jul 2018 to Dec 2021', 'Jan 2018 to Dec 2021'],
    ['an added skill', 'SQL, Pricing', 'SQL, Kubernetes, Pricing'],
    ['a changed number', 'from 31% to 22%', 'from 31% to 12%'],
    ['a changed degree', 'B.Tech, Computer Science', 'M.Tech, Computer Science'],
    ['a changed name', 'Asha Sample', 'Asha Sample, PhD'],
  ])('refuses %s', (_label, from, to) => {
    const edited = base.replace(from, to);
    expect(edited).not.toBe(base);
    const problems = guardResumeText(edited, PROFILE);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems[0]?.reason).toMatch(/not in your (confirmed )?profile/);
  });

  it('allows rewording, re-ordering and leaving lines out', () => {
    const edited = base
      .replace(
        'Cut checkout drop-off from 31% to 22% in two quarters.',
        'Brought checkout drop-off down from 31% to 22%.',
      )
      .replace('• Led a team of 6 across design and engineering.\n', '')
      .replace('SQL, Pricing, User research', 'User research, SQL');
    expect(guardResumeText(edited, PROFILE)).toEqual([]);
  });
});

describe('resumeCheckLines', () => {
  it('lists only the free-text lines: summary and highlights, not headings or lines rendered from the profile', () => {
    expect(resumeCheckLines(renderProfileResume(PROFILE))).toEqual([
      'Product manager with 6 years in payments.',
      '• Cut checkout drop-off from 31% to 22% in two quarters.',
      '• Led a team of 6 across design and engineering.',
      '• Built the weekly merchant health report used by 40 account managers.',
    ]);
  });
});

describe('profileSourceText', () => {
  it('holds every fact of the profile but not the candidate’s name', () => {
    const text = profileSourceText(PROFILE);
    expect(text).not.toContain('Asha');
    expect(text).toContain(
      'Senior Product Manager at Lantern Labs (fictional), Jan 2022 to now, Bengaluru',
    );
    // Each highlight carries the job it belongs to, so one line can back "At X I did Y".
    expect(text).toContain(
      '- As Senior Product Manager at Lantern Labs (fictional): Cut checkout drop-off from 31% to 22% in two quarters.',
    );
    expect(text).toContain('Skills: SQL, Pricing, User research');
    expect(text).toContain(
      'B.Tech, Computer Science, Example Institute of Technology, 2014 to 2018',
    );
  });
});
