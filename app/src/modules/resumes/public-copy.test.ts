import { describe, expect, it } from 'vitest';
import { inOrder, partOf, publicDocument } from './public-copy';
import {
  DEFAULT_SETTINGS,
  NO_CONTACT,
  resumeSettingsSchema,
  type PagePart,
  type ResumeSettings,
  type ResumeSource,
} from './types';
import { lookOf } from './web-resume/designs';

const SOURCE: ResumeSource = {
  fullName: 'Asha Sample',
  headline: 'Product manager',
  location: 'Pune',
  summary: 'Finds the step people give up on.',
  experience: [
    {
      company: 'Lantern Labs',
      title: 'Analyst',
      location: null,
      startYear: 2022,
      startMonth: 3,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      highlights: ['Built the first dashboard'],
    },
  ],
  education: [
    {
      institution: 'Example Institute',
      degree: 'B.Tech',
      fieldOfStudy: null,
      startYear: 2012,
      endYear: 2016,
    },
  ],
  skills: ['SQL'],
};
const SETTINGS: ResumeSettings = {
  ...DEFAULT_SETTINGS,
  extras: {
    ...DEFAULT_SETTINGS.extras,
    projects: [{ title: 'Shop ledger', link: '', dates: '', points: [] }],
    languages: ['English'],
  },
};
const pageOf = (page: Partial<ResumeSettings['page']> = {}) =>
  publicDocument(SOURCE, { ...SETTINGS, page: { ...SETTINGS.page, ...page } }, NO_CONTACT);
const partsOf = (page: Partial<ResumeSettings['page']> = {}) =>
  pageOf(page).sections.map((section) => partOf(section));

describe('the parts of the page on the web', () => {
  const usual = partsOf();

  it('are all told apart, projects from jobs too', () => {
    expect(usual).toContain('experience');
    expect(usual).toContain('projects');
    expect(usual).toContain('languages');
    expect(usual).not.toContain(null);
  });

  it('stand where they were moved to, and the rest follow as they were', () => {
    const order: PagePart[] = ['projects', 'skills'];
    expect(partsOf({ order })).toEqual([
      ...order,
      ...usual.filter((part) => part !== 'projects' && part !== 'skills'),
    ]);
    expect(inOrder(pageOf().sections, [])).toEqual(pageOf().sections);
  });

  it('are left off the page when hidden, wherever they stand', () => {
    expect(partsOf({ hidden: ['education'], order: ['education'] })).toEqual(
      usual.filter((part) => part !== 'education'),
    );
  });
});

describe('what they look for', () => {
  it('is on the page only when it was typed', () => {
    expect(pageOf()).not.toHaveProperty('note');
    expect(pageOf({ note: 'Product roles in Pune' }).note).toBe('Product roles in Pune');
  });

  it('is empty in settings from before it could be typed, or that cannot be read', () => {
    const { page: _, ...old } = DEFAULT_SETTINGS;
    expect(resumeSettingsSchema.parse(old).page).toEqual(DEFAULT_SETTINGS.page);
    const odd = { ...old, page: { note: 'x', order: ['gone'], hidden: [] } };
    expect(resumeSettingsSchema.parse(odd).page).toEqual(DEFAULT_SETTINGS.page);
  });
});

describe('stories told as cases', () => {
  const story = { title: 'The slow desk', problem: 'A long queue', action: 'Moved it', result: '' };
  const told = (design: 'cases' | 'profile') =>
    publicDocument(
      SOURCE,
      {
        ...SETTINGS,
        special: {
          ...SETTINGS.special,
          stories: [story, { title: 'Only a name', problem: '', action: '', result: '' }],
        },
        web: lookOf(design),
      },
      NO_CONTACT,
    ).stories;

  it('go on the page only in the design that tells them, and only when there is something to tell', () => {
    expect(told('cases')).toEqual([story]);
    expect(told('profile')).toBeUndefined();
  });
});
