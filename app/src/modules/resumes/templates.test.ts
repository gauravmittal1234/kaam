import { describe, expect, it } from 'vitest';
import { buildResume, educationKey } from './build';
import { figureOf } from './figures';
import { ASHA } from './fixtures';
import { toPlainText } from './plain-text';
import { groupSkills } from './skill-groups';
import { roleOf } from './templates';
import { DEFAULT_SETTINGS, resumeSettingsSchema } from './types';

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
