import { describe, expect, it } from 'vitest';
import { buildResume, educationKey } from './build';
import { figureOf } from './figures';
import { ASHA } from './fixtures';
import { toPlainText } from './plain-text';
import { groupSkills } from './skill-groups';
import { FOR_ROLE, RESUME_ROLES, roleOf, TEMPLATE } from './templates';
import { DEFAULT_SETTINGS, RESUME_FORMATS, resumeSettingsSchema } from './types';

const titles = (document: ReturnType<typeof buildResume>) =>
  document.sections.map((section) => section.title);

describe('the figure of a line', () => {
  it.each([
    ['Cut checkout drop-off from 31% to 22% in two quarters', '31% to 22%'],
    ['Cut billing time from 12 minutes to 5 minutes', '12 to 5 minutes'],
    ['Cut the wait from 3 days to 4 hours', '3 days to 4 hours'],
    ['Grew repeat orders to ₹4.2 crore a month', '₹4.2 crore'],
    ['Raised sign-ups by 40% in a year', '40%'],
    ['Moved 14,000 merchants to a new report', '14,000 merchants'],
    ['Built the report used by 40 account managers', '40 account managers'],
    ['Opened 3 new stores', '3 new stores'],
    ['Led a team of 9 across product', 'Team of 9'],
    ['Trained store managers to read it', null],
    ['Joined in 2019 and wrote the guide', null],
  ])('%s', (text, figure) => {
    expect(figureOf(text)).toBe(figure);
    // Copied from the line, never worked out.
    for (const digits of figure?.match(/[\d.,]+/g) ?? []) expect(text).toContain(digits);
  });
});

describe('the role of a person', () => {
  it.each([
    ['Senior Product Manager, payments', 'product'],
    ['Backend Engineer at a bank', 'tech'],
    ['Head of Marketing', 'leadership'],
    ['Performance marketer', 'marketing'],
    ['UX designer', 'design'],
    ['Chartered accountant', 'business'],
    ['Mechanical engineer', 'business'],
    ['Final year student', 'starting'],
    ['Poet', null],
  ])('%s', (headline, role) => expect(roleOf(headline, null)).toBe(role));

  it('looks at the latest title when the headline says nothing', () => {
    expect(roleOf('Curious and kind', 'Data Scientist')).toBe('tech');
  });

  it('has five templates to offer, one of them the safest, and leaves none out', () => {
    for (const role of RESUME_ROLES) {
      expect(new Set(FOR_ROLE[role]).size).toBe(5);
      expect(FOR_ROLE[role]).toContain('classic');
    }
    expect(new Set(Object.values(FOR_ROLE).flat()).size).toBe(RESUME_FORMATS.length);
  });
});

describe('skills in groups', () => {
  it('sorts the known ones and keeps the rest', () => {
    const groups = groupSkills(['Go', 'React', 'PostgreSQL', 'Docker', 'Pair work']);
    expect(groups?.map((group) => group.skills.join())).toEqual([
      'Go',
      'React',
      'PostgreSQL',
      'Docker',
      'Pair work',
    ]);
  });
  it('stays one list when few are known', () => {
    expect(groupSkills(['SQL', 'Negotiation', 'Hiring', 'Budgets', 'Excel'])).toBeNull();
  });
});

describe('a template', () => {
  const every = (format: (typeof RESUME_FORMATS)[number], source = ASHA) =>
    buildResume(source, { ...DEFAULT_SETTINGS, format });

  it.each(RESUME_FORMATS)('%s says every line of work once', (format) => {
    const text = toPlainText(every(format));
    for (const line of ASHA.experience.flatMap((job) => job.highlights)) {
      expect(text.split(line)).toHaveLength(2);
    }
  });

  it('draws large figures only when it has two or more', () => {
    const results = every('metrics').sections.find((section) => section.kind === 'results');
    expect(results?.kind === 'results' && results.items.map((item) => item.figure)).toEqual([
      '31% to 22%',
      '₹4.2 crore',
      '14,000 merchants',
    ]);
    const one = {
      ...ASHA,
      experience: [{ ...ASHA.experience[0]!, highlights: ['Cut costs by 12%', 'Wrote a guide'] }],
    };
    const few = every('metrics', one).sections.find((section) => section.kind === 'results');
    expect(few?.kind === 'results' && few.items[0]?.figure).toBeUndefined();
  });

  it('proves skills with the lines that name them', () => {
    const source = {
      ...ASHA,
      skills: ['Figma', 'SQL', 'C++'],
      experience: [
        {
          ...ASHA.experience[0]!,
          highlights: ['Wrote SQL reports', 'Ported it to C++', 'Hired 2'],
        },
      ],
    };
    const document = every('skills', source);
    const proof = document.sections.find((section) => section.kind === 'proof');
    expect(proof?.kind === 'proof' && proof.skills.map((skill) => skill.name)).toEqual([
      'SQL',
      'C++',
    ]);
    const work = document.sections.find((section) => section.kind === 'experience');
    expect(work?.kind === 'experience' && work.jobs[0]?.points).toEqual(['Hired 2']);
  });

  it('keeps every part of the profile in each order', () => {
    for (const format of RESUME_FORMATS) {
      expect(TEMPLATE[format].order).toEqual(
        expect.arrayContaining(['summary', 'experience', 'education', 'skills', 'projects']),
      );
    }
  });
});

describe('what is typed beside the profile', () => {
  const extras = {
    projects: [
      {
        title: 'Refund tracker',
        link: 'github.com/asha/refunds',
        dates: '2025',
        points: ['Built it', ''],
      },
      { title: '', link: 'javascript:alert(1)', dates: '', points: [] },
    ],
    achievements: ['2nd of 140 teams'],
    certificates: [],
    languages: ['Hindi', 'English'],
    marks: [{ key: educationKey(ASHA.education[0]!), text: '8.4 CGPA' }],
  };
  it('is on the resume, without the empty ones', () => {
    const document = buildResume(ASHA, { ...DEFAULT_SETTINGS, extras });
    expect(titles(document)).toEqual([
      'Summary',
      'Experience',
      'Projects',
      'Achievements',
      'Education',
      'Skills',
      'Languages',
    ]);
    const text = toPlainText(document);
    for (const part of [
      'Refund tracker',
      'github.com/asha/refunds',
      '- 2nd of 140 teams',
      '8.4 CGPA',
      'Hindi, English',
    ]) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain('javascript');
  });
  it('is empty for settings saved before it existed', () => {
    const { extras: _, ...before } = DEFAULT_SETTINGS;
    expect(resumeSettingsSchema.parse(before).extras).toEqual(DEFAULT_SETTINGS.extras);
  });
});
