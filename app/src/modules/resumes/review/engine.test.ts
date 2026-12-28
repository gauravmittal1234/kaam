import { describe, expect, it } from 'vitest';
import { jobKeys } from '../build';
import { ASHA } from '../fixtures';
import { DEFAULT_SETTINGS, type ResumeSettings, type ResumeSource } from '../types';
import { reviewResume } from './engine';
import { longestGap } from './gap';
import { askedSkills, aimAt } from './skills';
import type { CheckId, Family, Finding } from './types';

const TODAY = new Date('2026-12-29');
const CONTACT: ResumeSettings['contact'] = {
  email: 'asha.sample@candidates.example',
  phone: '+91 98765 43210',
  city: null,
  links: ['linkedin.com/in/asha-sample'],
};
const SETTINGS: ResumeSettings = { ...DEFAULT_SETTINGS, contact: CONTACT };
type Job = ResumeSource['experience'][number];
const job = (more: Partial<Job>): Job => ({ ...(ASHA.experience[0] as Job), ...more });

const review = (
  source: Partial<ResumeSource> = {},
  settings: Partial<ResumeSettings> & { extras?: object } = {},
  aim: { title: string; asks: string[] } | null = null,
) =>
  reviewResume({
    source: { ...ASHA, ...source },
    settings: { ...SETTINGS, ...settings } as ResumeSettings,
    job: aim,
    today: TODAY,
  });
const checks = (...args: Parameters<typeof review>) => review(...args).open.map((f) => f.check);
const one = (check: CheckId, ...args: Parameters<typeof review>): Finding => {
  const found = review(...args).open.find((finding) => finding.check === check);
  if (!found) throw new Error(`no ${check}`);
  return found;
};
const contact = (more: Partial<typeof CONTACT>) => ({ contact: { ...CONTACT, ...more } });
const aimedAt = (family: Family) => ({
  review: { target: { kind: 'family' as const, family }, setAside: [] },
});

describe('a good resume', () => {
  it('has nothing to improve, and is told what is strong', () => {
    const result = review();
    expect(result.open).toEqual([]);
    expect(result.good).toBeGreaterThan(10);
    expect(result.strengths).toContain('It fits on one page.');
    expect(result.family).toBe('product');
  });
  it('says the same thing every time', () => {
    expect(review()).toEqual(review());
  });
  it('counts something left as it is as dealt with', () => {
    const headline = 'Fresher';
    const id = review({ headline }).open[0]?.id as string;
    const after = review({ headline }, { review: { target: null, setAside: [id] } });
    expect(after.open).toEqual([]);
    expect(after.aside.map((finding) => finding.id)).toEqual([id]);
  });
  it('does not read what is not on the resume', () => {
    const experience = ASHA.experience.map((item, index) =>
      index === 2
        ? { ...item, highlights: [...item.highlights, 'Responsible for the launch of refunds'] }
        : item,
    );
    const key = jobKeys(experience)[2];
    expect(checks({ experience })).toContain('weak-opening');
    expect(checks({ experience }, { hiddenJobs: [key?.key as string] })).toEqual([]);
    expect(checks({ experience }, { hiddenLines: [key?.lines[2] as string] })).toEqual([]);
  });
});

describe('contact', () => {
  it('asks for a way to be reached before anything else', () => {
    const [first] = review({}, contact({ email: '', phone: '' })).open;
    expect(first?.check).toBe('contact');
    expect(first?.tool).toEqual({ kind: 'contact', fields: ['email', 'phone'] });
  });
  it('asks for the one that is missing', () => {
    expect(one('contact', {}, contact({ phone: '' })).title).toBe('Add your phone number');
  });
  it.each(['cool.boy.rahul@example.com', 'priya4u@example.com', 'naughtyguy99@example.com'])(
    'questions %s',
    (email) => expect(checks({}, contact({ email }))).toContain('email-name'),
  );
  it.each([
    'rahul.verma95@example.com',
    'k.lovely.joseph@example.com',
    'kingsley.d@example.com',
    'starling.ravi@example.com',
    'badrinath@example.com',
    'queenie.dsouza@example.com',
  ])('does not question %s', (email) =>
    expect(checks({}, contact({ email }))).not.toContain('email-name'),
  );
  it('asks each kind of work for its own link', () => {
    const none = contact({ links: [] });
    expect(one('link', {}, none).title).toBe('Add your LinkedIn link');
    expect(one('link', {}, { ...none, ...aimedAt('design') }).title).toBe('Add your portfolio');
    expect(one('link', {}, { ...none, ...aimedAt('tech') }).title).toBe('Add a link to your code');
    // LinkedIn is not a portfolio. A site of one's own is.
    expect(checks({}, aimedAt('design'))).toContain('link');
    expect(
      checks({}, { ...contact({ links: ['asha.example.com'] }), ...aimedAt('design') }),
    ).not.toContain('link');
  });
});

describe('the headline and the summary', () => {
  it('offers a headline from the person’s own facts', () => {
    const found = one('headline-missing', { headline: null });
    expect(found.options.map((option) => option.parts?.join(''))).toContain(
      'Senior Product Manager at Lantern Labs',
    );
  });
  it('questions a headline anyone could have', () => {
    expect(checks({ headline: 'Seeking a challenging role' })).toContain('headline-vague');
    expect(checks({ headline: 'Fresher' })).toContain('headline-vague');
    expect(checks({ headline: 'Chartered accountant' })).not.toContain('headline-vague');
  });
  it('asks for a summary, and for one of their own', () => {
    expect(checks({ summary: null })).toContain('summary-missing');
    expect(
      checks({
        summary:
          'Seeking a challenging position in a reputed organisation where I can utilise my skills.',
      }),
    ).toContain('summary-generic');
    expect(checks({ summary: 'Hard working, self motivated and a good team player.' })).toContain(
      'summary-generic',
    );
  });
  it('offers to keep the first sentences of a long one', () => {
    const summary = Array.from(
      { length: 9 },
      () => 'I find where people give up and fix the one step they give up on most.',
    ).join(' ');
    const found = one('summary-long', { summary });
    expect(found.options[0]?.parts?.join('').split('.').length).toBe(4);
  });
  it('takes private details out and keeps the rest', () => {
    const found = one('personal', {
      summary: 'Accountant for small shops. Date of birth: 4 May 1994. Married.',
    });
    expect(found.options[0]?.parts).toEqual(['Accountant for small shops.']);
  });
});

describe('skills', () => {
  it('finds what the lines name and the list leaves out', () => {
    const found = one('skills-unlisted', {
      experience: [
        job({
          highlights: ['Built 12 reports in Tableau and Python that replaced a weekly sheet'],
        }),
      ],
    });
    expect(found.tool).toMatchObject({ add: [{ name: 'Tableau' }, { name: 'Python' }] });
  });
  it('asks for more when there are hardly any, and for fewer when there are too many', () => {
    expect(checks({ skills: ['SQL'] })).toContain('skills-few');
    expect(checks({ skills: Array.from({ length: 34 }, (_, i) => `Skill ${i}`) })).toContain(
      'skills-many',
    );
  });
  it('takes off words that are not skills', () => {
    const skills = ['SQL', 'Figma', 'UPI', 'Hard working', 'Punctual'];
    expect(one('skills-soft', { skills }).options[0]?.edits).toEqual([
      { kind: 'skills', from: skills, to: ['SQL', 'Figma', 'UPI'] },
    ]);
  });
});

describe('jobs', () => {
  it('asks what was done in a job with no lines', () => {
    const [first, ...rest] = ASHA.experience as [Job, ...Job[]];
    const found = one('job-empty', { experience: [{ ...first, highlights: [] }, ...rest] });
    expect(found.title).toBe('Say what you did at Lantern Labs');
    expect(found.options.length).toBeGreaterThan(1);
  });
  it('asks for more in the latest job when an older one says more', () => {
    const [first, ...rest] = ASHA.experience as [Job, ...Job[]];
    const experience = [{ ...first, highlights: first.highlights.slice(0, 1) }, ...rest];
    expect(checks({ experience })).toContain('job-thin');
  });
  it('offers the weakest lines of a crowded job first', () => {
    const highlights = [
      ...Array.from(
        { length: 9 },
        (_, i) => `Opened ${i + 2} stores in district ${'abcdefghi'[i]}`,
      ),
      'Wrote the visitor book',
    ];
    const { tool } = one('job-many', { experience: [job({ highlights })] });
    expect(tool?.kind === 'hide' && tool.lines[0]?.text).toBe('Wrote the visitor book');
  });
  it('checks dates that cannot be, are missing, or do not match', () => {
    const [first, second, third] = ASHA.experience as [Job, Job, Job];
    expect(checks({ experience: [first, { ...second, endYear: 2018 }, third] })).toContain(
      'dates-wrong',
    );
    expect(checks({ experience: [{ ...first, startYear: 2031 }] })).toContain('dates-wrong');
    expect(checks({ experience: [{ ...first, startYear: null, startMonth: null }] })).toContain(
      'dates-missing',
    );
    expect(checks({ experience: [first, { ...second, startMonth: null }, third] })).toContain(
      'dates-uneven',
    );
  });
  it('asks a sales person about targets, and nobody else', () => {
    expect(checks({}, aimedAt('sales'))).toContain('no-target');
    expect(checks()).not.toContain('no-target');
  });
  it('sees the same line twice, and the same verb over and over', () => {
    const highlights = [
      'Managed 12 vendors in Pune',
      'Managed stock worth ₹3 crore',
      'Managed 40 drivers across two shifts',
      'Managed 12 vendors in Pune.',
    ];
    const found = checks({ experience: [job({ highlights })] });
    expect(found).toContain('duplicate');
    expect(found).toContain('same-opening');
  });
  it('makes the ends of lines agree in one press', () => {
    const highlights = [
      'Opened 4 stores.',
      'Hired 20 people.',
      'Cut rent by 8%',
      'Ran 3 audits',
      'Signed 9 dealers',
    ];
    const [option] = one('full-stops', { experience: [job({ highlights })] }).options;
    expect(option?.edits?.[0]).toMatchObject({
      to: highlights.map((text, was) => ({ was, text: text.replace(/\.$/, '') })),
    });
  });
  it('does not ask a current job to be told in the past', () => {
    expect(
      checks({ experience: [job({ highlights: ['Lead a team of 9 people'] })] }),
    ).not.toContain('tense');
  });
});

describe('gaps', () => {
  const at = (company: string, start: [number, number], end: [number, number] | null) =>
    job({
      company,
      startYear: start[0],
      startMonth: start[1],
      endYear: end?.[0] ?? null,
      endMonth: end?.[1] ?? null,
      isCurrent: end === null,
    });
  it('finds the longest one and its months', () => {
    expect(
      longestGap([at('B Works', [2024, 3], null), at('A Works', [2020, 1], [2023, 5])], TODAY),
    ).toEqual({
      months: 9,
      after: 'A Works',
      before: 'B Works',
      start: { year: 2023, month: 6 },
      end: { year: 2024, month: 2 },
    });
  });
  it('sees a gap up to today, unless a job may still be going', () => {
    expect(longestGap([at('A Works', [2020, 1], [2026, 1])], TODAY)?.months).toBe(10);
    expect(longestGap([{ ...at('A Works', [2020, 1], null), isCurrent: false }], TODAY)).toBeNull();
  });
  it('reads a year alone kindly, and jobs that overlap as one stretch', () => {
    expect(
      longestGap(
        [
          { ...at('B Works', [2022, 1], null), startMonth: null },
          { ...at('A Works', [2019, 1], [2021, 1]), endMonth: null },
        ],
        TODAY,
      ),
    ).toBeNull();
    expect(
      longestGap(
        [
          at('C Works', [2023, 1], null),
          at('B Works', [2020, 6], [2021, 1]),
          at('A Works', [2019, 1], [2022, 12]),
        ],
        TODAY,
      ),
    ).toBeNull();
  });
});

describe('the whole page', () => {
  const long = Array.from({ length: 14 }, (_, i) =>
    job({
      company: `Example ${i}`,
      startYear: 2012 + (i % 14),
      highlights: Array.from(
        { length: 6 },
        (_, line) =>
          `Opened ${line + i + 2} stores in town ${i}${line} and hired the people who ran each of them for the first year`,
      ),
    }),
  );
  it('asks for two pages at most, and offers the lines to hide', () => {
    const found = one('too-long', { experience: long });
    expect(found.title).toBe('Bring it down to two pages');
    expect(found.tool?.kind).toBe('hide');
  });
  it('asks for one page in the first years of work', () => {
    const experience = long.slice(0, 8).map((item) => ({ ...item, startYear: 2025 }));
    expect(one('too-long', { experience }).title).toBe('Bring it down to one page');
  });
  it('warns of letters the PDF cannot show', () => {
    expect(checks({ headline: 'பொறியாளர் at a bank' })).toContain('letters');
    expect(checks({ headline: 'मैनेजर at a bank' })).not.toContain('letters');
  });
});

describe('projects and achievements typed on the Resume screen', () => {
  const extras = { projects: [], achievements: [], certificates: [], languages: [], marks: [] };
  const fresher = { experience: [], headline: 'B.E. in Computer Engineering, Pune' };
  it('asks for a project early on, where there is a place for one', () => {
    expect(one('no-projects', fresher, { extras }).tool).toMatchObject({
      href: '/resume#projects',
    });
    expect(checks(fresher)).not.toContain('no-projects');
    expect(checks({}, { extras })).not.toContain('no-projects');
  });
  it('reads their lines too, and says which one it means', () => {
    const projects = [
      { title: 'Bus times', link: '', dates: '', points: ['Responsible for building the app'] },
    ];
    const found = one('weak-opening', fresher, { extras: { ...extras, projects } });
    expect(found.place).toMatchObject({ kind: 'extra', list: 'project', at: 0, line: 0 });
    expect(found.where).toBe('Bus times');
  });
});

describe('aiming at a job', () => {
  const posting =
    'We need a product manager who knows SQL, Mixpanel and A/B testing. Payments experience helps. You will work with Figma files.';
  const asks = askedSkills(posting, ASHA.skills);
  it('reads the skills a posting names', () => {
    expect(asks).toEqual(
      expect.arrayContaining(['SQL', 'Mixpanel', 'A/B testing', 'Payments', 'Figma']),
    );
  });
  it('sorts them into listed, in a line only, and not there', () => {
    const view = aimAt(['SQL', 'Mixpanel', 'UPI'], {
      ...ASHA,
      skills: ['Advanced SQL'],
    });
    expect(view.listed).toEqual(['SQL']);
    expect(view.inLines.map((item) => item.name)).toEqual(['UPI']);
    expect(view.absent).toEqual(['Mixpanel']);
    expect(view.lines[0]?.text).toContain('UPI flow');
  });
  it('reads the resume as one for that kind of work', () => {
    expect(review({}, {}, { title: 'Account Executive', asks: [] }).family).toBe('sales');
  });
});
