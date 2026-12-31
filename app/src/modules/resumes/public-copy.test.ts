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
import { jobKey, NO_SHOWCASE, NOTHING_ADDED } from './showcase';
import { buildResume } from './build';
import { lookOf, WEB_DESIGNS } from './web-resume/designs';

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

describe('stories they told before there was a place for them', () => {
  const story = { title: 'The slow desk', problem: 'A long queue', action: 'Moved it', result: '' };
  const settings = {
    ...SETTINGS,
    special: {
      ...SETTINGS.special,
      stories: [story, { title: 'Only a name', problem: '', action: '', result: '' }],
    },
  };
  it('are on the page in every design, in their own words, when there is something to tell', () => {
    for (const design of WEB_DESIGNS) {
      const page = publicDocument(SOURCE, { ...settings, web: lookOf(design) }, NO_CONTACT);
      expect(page.stories).toEqual([story]);
    }
  });
  it('give way to what they write in the new place, even when that is nothing', () => {
    const page = publicDocument(SOURCE, { ...settings, showcase: NO_SHOWCASE }, NO_CONTACT);
    expect(page).not.toHaveProperty('stories');
    expect(page).not.toHaveProperty('showcase');
  });
});

describe('the line they add to a job', () => {
  const text = 'Used by 40 <b>shops</b> & saved "2 hours" a day';
  const added = {
    ...NOTHING_ADDED,
    job: jobKey({ title: 'Analyst', company: 'Lantern Labs' }),
    text,
  };
  const pointsOf = (settings: ResumeSettings) =>
    publicDocument(SOURCE, settings, NO_CONTACT).sections.flatMap((section) =>
      section.kind === 'experience' ? section.jobs.map((job) => job.points) : [],
    );

  it('stands last under that job on the page, word for word, and nowhere in the file', () => {
    expect(pointsOf({ ...SETTINGS, added })).toEqual([['Built the first dashboard', text], []]);
    expect(JSON.stringify(buildResume(SOURCE, { ...SETTINGS, added }))).not.toContain('40 <b>');
  });
  it('goes with its job, and one can be a project', () => {
    expect(pointsOf({ ...SETTINGS, added: { ...added, job: 'gone | gone' } })).toEqual(
      pointsOf(SETTINGS),
    );
    const project = { ...added, job: jobKey({ title: 'Shop ledger', company: null }) };
    expect(pointsOf({ ...SETTINGS, added: project })).toEqual([
      ['Built the first dashboard'],
      [text],
    ]);
  });
  it('is nothing in older settings, and "Not now" is kept', () => {
    const { added: _, ...old } = DEFAULT_SETTINGS;
    expect(resumeSettingsSchema.parse(old).added).toEqual(NOTHING_ADDED);
    const closed = { ...NOTHING_ADDED, isClosed: true };
    expect(resumeSettingsSchema.parse({ ...old, added: closed }).added).toEqual(closed);
  });
});
