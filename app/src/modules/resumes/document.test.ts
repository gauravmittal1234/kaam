import { describe, expect, it } from 'vitest';
import { addressFromName, addressProblem } from './address';
import { buildResume, jobKeys, orderedSkills } from './build';
import { estimatePages } from './estimate';
import { figureStrength, strongestLines } from './figures';
import { dispositionFor, fileNameFor } from './files';
import { ASHA } from './fixtures';
import { listImprovements, longestGap } from './improve';
import { caseStudyFromPitch, resumeFromPitch } from './pitch-document';
import { toPlainText } from './plain-text';
import {
  DEFAULT_SETTINGS,
  RESUME_FORMATS,
  resumeSettingsSchema,
  safeLink,
  type ResumeDocument,
  type ResumeSettings,
} from './types';

const settings = (change: Partial<ResumeSettings> = {}): ResumeSettings => ({
  ...DEFAULT_SETTINGS,
  ...change,
});
const kinds = (document: ResumeDocument) => document.sections.map((section) => section.kind);
const jobsOf = (document: ResumeDocument) =>
  document.sections.flatMap((section) => (section.kind === 'experience' ? section.jobs : []));

describe('a resume made from a profile', () => {
  it('holds the profile and nothing it was not given', () => {
    const document = buildResume(ASHA, DEFAULT_SETTINGS);
    expect(document).toMatchObject({
      name: 'Asha Sample',
      headline: ASHA.headline,
      contact: [{ kind: 'city', text: 'Bengaluru' }],
    });
    expect(kinds(document)).toEqual(['summary', 'experience', 'education', 'skills']);
    expect(jobsOf(document)[0]).toMatchObject({
      title: 'Senior Product Manager',
      company: 'Lantern Labs',
      dates: 'Mar 2022 to present',
    });
    expect(jobsOf(document)[1]?.dates).toBe('Jun 2019 to Feb 2022');
  });

  it('leaves out hidden sections, jobs and lines', () => {
    const [first, second] = jobKeys(ASHA.experience);
    const document = buildResume(
      ASHA,
      settings({
        sections: { summary: false, experience: true, education: true, skills: false },
        hiddenJobs: [second!.key],
        hiddenLines: [first!.lines[2]!],
      }),
    );
    expect(kinds(document)).toEqual(['experience', 'education']);
    expect(jobsOf(document).map((job) => job.company)).toEqual([
      'Lantern Labs',
      'Paper Boat Works',
    ]);
    expect(jobsOf(document)[0]?.points).toHaveLength(3);
    expect(toPlainText(document)).not.toContain('team of 9');
  });

  it('knows a job and a line again after a save, and shows a reworded line', () => {
    const before = jobKeys(ASHA.experience);
    const after = jobKeys(
      ASHA.experience.map((job, index) =>
        index === 0
          ? { ...job, title: 'Lead', highlights: ['Something new', ...job.highlights.slice(1)] }
          : job,
      ),
    );
    expect(after.map((job) => job.key)).toEqual(before.map((job) => job.key));
    expect(after[0]?.lines[0]).not.toBe(before[0]?.lines[0]);
    expect(after[0]?.lines.slice(1)).toEqual(before[0]?.lines.slice(1));
    // Two roles that look the same are still two.
    const twins = jobKeys([ASHA.experience[0]!, ASHA.experience[0]!]);
    expect(
      new Set([...twins.map((job) => job.key), ...twins.flatMap((job) => job.lines)]).size,
    ).toBe(10);
    expect(
      resumeSettingsSchema.safeParse(
        settings({ hiddenJobs: twins.map((job) => job.key), hiddenLines: twins[1]!.lines }),
      ).success,
    ).toBe(true);
  });

  it('orders skills as chosen, with new ones after', () => {
    expect(orderedSkills(['SQL', 'Figma', 'UPI'], ['upi', 'Gone', 'SQL'])).toEqual([
      'UPI',
      'SQL',
      'Figma',
    ]);
  });

  it('puts the strongest results first in Impact, and says each line once', () => {
    const document = buildResume(ASHA, settings({ format: 'impact' }));
    const [first] = document.sections;
    expect(first?.kind).toBe('results');
    const results = first?.kind === 'results' ? first.items : [];
    expect(results.map((item) => item.from)).toEqual([
      'Lantern Labs',
      'Lantern Labs',
      'Tidewater Example',
      'Tidewater Example',
    ]);
    const text = toPlainText(document);
    for (const line of ASHA.experience.flatMap((job) => job.highlights)) {
      expect(text.split(line).length - 1, line).toBe(1);
    }
    // Somebody with no figures gets no empty box.
    const plain = { ...ASHA, experience: [{ ...ASHA.experience[0]!, highlights: ['Led design'] }] };
    expect(kinds(buildResume(plain, settings({ format: 'impact' })))[0]).toBe('summary');
  });

  it('shows contact lines as typed, and only real links', () => {
    const { contact } = buildResume(
      ASHA,
      settings({
        contact: {
          email: 'asha@example.test',
          phone: '+91 98765 43210',
          city: '',
          links: ['linkedin.com/in/asha/', 'javascript:alert(1)', ''],
        },
      }),
    );
    expect(contact).toEqual([
      { kind: 'email', text: 'asha@example.test', href: 'mailto:asha@example.test' },
      { kind: 'phone', text: '+91 98765 43210', href: 'tel:+919876543210' },
      { kind: 'link', text: 'linkedin.com/in/asha', href: 'https://linkedin.com/in/asha/' },
    ]);
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,x',
      'http://a:b@example.com',
      'x y.com',
    ]) {
      expect(safeLink(bad), bad).toBeNull();
    }
  });

  it('keeps an em dash out of the words we add', () => {
    for (const format of RESUME_FORMATS) {
      expect(toPlainText(buildResume(ASHA, settings({ format })))).not.toContain('—');
    }
  });
});

describe('a line with a figure', () => {
  it('is money, a share, a multiple or a count, and not a year or a name', () => {
    for (const text of [
      'Cut cost by ₹4 crore',
      'Grew 12%',
      'Made it 3x faster',
      'Tickets halved',
    ]) {
      expect(figureStrength(text), text).toBe(2);
    }
    for (const text of ['Led a team of 9', 'Trained two managers', 'Moved 14,000 shops']) {
      expect(figureStrength(text), text).toBe(1);
    }
    for (const text of ['Ran the 2019 launch', 'Sold B2B software', 'Wrote Java 8', 'Led design']) {
      expect(figureStrength(text), text).toBe(0);
    }
  });

  it('is taken at most twice from one job', () => {
    const points = ['Grew 1%', 'Grew 2%', 'Grew 3%'];
    expect(strongestLines([{ points }, { points: ['Led 4 people'] }])).toEqual([
      { job: 0, point: 0 },
      { job: 0, point: 1 },
      { job: 1, point: 0 },
    ]);
  });
});

describe('what to improve', () => {
  const today = new Date(2026, 11, 27);
  const ids = (source = ASHA, own = DEFAULT_SETTINGS) =>
    listImprovements(source, own, today).map((item) => item.id);
  const reachable = settings({
    contact: { ...DEFAULT_SETTINGS.contact, email: 'asha@example.test' },
  });

  it('says nothing about a good resume, and never gives a score', () => {
    expect(ids(ASHA, reachable)).toEqual([]);
    expect(JSON.stringify(listImprovements(ASHA, DEFAULT_SETTINGS, today))).not.toMatch(
      /score|\/ ?100|out of/i,
    );
  });

  it('names what is missing', () => {
    const [current, earlier] = ASHA.experience;
    expect(ids()).toEqual(['contact']);
    expect(ids({ ...ASHA, summary: ' ' }, reachable)).toEqual(['summary']);
    expect(
      ids({ ...ASHA, experience: [{ ...current!, highlights: [] }, earlier!] }, reachable),
    ).toContain('no-results');
    expect(
      ids(
        { ...ASHA, experience: [{ ...current!, highlights: ['Led design', 'Ran it'] }] },
        reachable,
      ),
    ).toContain('no-figure');
    expect(ids({ ...ASHA, experience: [{ ...current!, startYear: null }] }, reachable)).toContain(
      'no-dates',
    );
    const many = Array.from({ length: 5 }, () => ASHA.experience).flat();
    expect(ids({ ...ASHA, experience: many }, reachable)).toContain('too-long');
    expect(ids({ ...ASHA, fullName: 'ஆஷா' }, reachable)).toContain('letters');
    expect(ids({ ...ASHA, fullName: 'आशा' }, reachable)).toEqual([]);
  });

  it('does not count a job that is hidden', () => {
    const bare = { ...ASHA.experience[2]!, highlights: [] };
    const source = { ...ASHA, experience: [...ASHA.experience.slice(0, 2), bare] };
    const hidden = { ...reachable, hiddenJobs: [jobKeys(source.experience)[2]!.key] };
    expect(ids(source, reachable)).toContain('no-results');
    expect(ids(source, hidden)).not.toContain('no-results');
  });

  it('finds the longest gap, and reads a year on its own kindly', () => {
    const job = { ...ASHA.experience[0]!, isCurrent: false };
    const span = (company: string, from: [number, number | null], to: [number, number | null]) => ({
      ...job,
      company,
      startYear: from[0],
      startMonth: from[1],
      endYear: to[0],
      endMonth: to[1],
    });
    const now = { ...job, company: 'Now', startYear: 2022, startMonth: 1, isCurrent: true };
    expect(longestGap([now, span('A', [2018, 1], [2021, 1])], today)).toEqual({
      months: 11,
      after: 'A',
      before: 'Now',
    });
    // 2021 alone may be December, so nothing is said.
    expect(longestGap([now, span('A', [2018, null], [2021, null])], today)).toBeNull();
    // A second job at the same time covers the gap.
    expect(
      longestGap([now, span('A', [2018, 1], [2021, 1]), span('B', [2019, 1], [2021, 12])], today),
    ).toBeNull();
    expect(longestGap([span('A', [2018, 1], [2025, 12])], today)?.before).toBeNull();
  });
});

describe('the length of a resume', () => {
  it('is less in Compact than in Classic', () => {
    const long = { ...ASHA, experience: Array.from({ length: 6 }, () => ASHA.experience).flat() };
    const pages = (format: ResumeSettings['format']) =>
      estimatePages(buildResume(long, settings({ format })), format);
    expect(pages('compact')).toBeLessThan(pages('classic'));
    expect(estimatePages(buildResume(ASHA, DEFAULT_SETTINGS), 'classic')).toBe(1);
  });
});

describe('the approved words of a pitch', () => {
  const BODY = [
    'Asha Sample',
    'Product manager · Bengaluru',
    '',
    'Summary',
    'Eight years in payments.',
    '',
    'Experience',
    'Senior Product Manager — Lantern Labs · Jan 2022 to now · Bengaluru',
    '• Cut drop-off from 31% to 22%.',
    'Analyst — Paper Boat · until 2021',
    '',
    'Education',
    'B.E., Computers — College of Example · 2012 to 2016',
    '',
    'Skills',
    'SQL, Pricing',
  ].join('\n');

  it('are laid out part by part', () => {
    const document = resumeFromPitch(BODY);
    expect(document).toMatchObject({
      name: 'Asha Sample',
      headline: 'Product manager · Bengaluru',
      contact: [],
    });
    expect(kinds(document)).toEqual(['summary', 'experience', 'education', 'skills']);
    expect(jobsOf(document)).toEqual([
      {
        title: 'Senior Product Manager',
        company: 'Lantern Labs',
        dates: 'Jan 2022 to now',
        location: 'Bengaluru',
        points: ['Cut drop-off from 31% to 22%.'],
      },
      { title: 'Analyst', company: 'Paper Boat', dates: 'until 2021', location: null, points: [] },
    ]);
    expect(document.sections[2]).toMatchObject({
      entries: [{ title: 'B.E., Computers', place: 'College of Example', dates: '2012 to 2016' }],
    });
  });

  it('are all there, whatever shape they were edited into', () => {
    const words = (text: string) => (text.match(/[\p{L}\p{N}%₹]+/gu) ?? []).sort();
    const flat = (value: unknown): string =>
      typeof value === 'string'
        ? value
        : Array.isArray(value)
          ? value.map(flat).join(' ')
          : value && typeof value === 'object'
            ? Object.entries(value)
                .filter(([key]) => key !== 'kind' && key !== 'href')
                .map(([, item]) => flat(item))
                .join(' ')
            : '';
    for (const body of [
      BODY,
      'Asha Sample\nOne line\nAnother line\nExperience\n• A line with no job\nJust words, no dash',
      'Asha Sample\nSkills\nSQL, C++\n• Pricing\nSummary\nOne\nTwo\nEducation\nSchool',
      'Asha Sample',
    ]) {
      // A heading over nothing is the only thing that may go.
      expect(words(flat(resumeFromPitch(body))), body).toEqual(words(body));
    }
  });

  it('keep the headings of a case study', () => {
    expect(
      caseStudyFromPitch({
        title: ' An idea ',
        body: 'The problem\nPeople leave.',
        author: 'Asha',
      }),
    ).toEqual({
      title: 'An idea',
      author: 'Asha',
      blocks: [
        { kind: 'heading', text: 'The problem' },
        { kind: 'paragraph', text: 'People leave.' },
      ],
    });
  });
});

describe('the name of a file', () => {
  it('is the person’s own, without anything a file system or a header minds', () => {
    expect(fileNameFor('Asha Sample', 'Resume', 'pdf')).toBe('Asha Sample - Resume.pdf');
    expect(fileNameFor('आशा', 'Case study', 'pdf')).toBe('आशा - Case study.pdf');
    expect(fileNameFor('../../A/B\r\nBcc: "x"', 'Resume', 'pdf')).toBe('A B Bcc x - Resume.pdf');
    expect(fileNameFor(' \u202e ', 'Resume', 'pdf')).toBe('Resume.pdf');
  });

  it('is written for every browser', () => {
    expect(dispositionFor("आशा O'Neil - Resume.pdf")).toBe(
      `attachment; filename="O'Neil - Resume.pdf"; filename*=UTF-8''%E0%A4%86%E0%A4%B6%E0%A4%BE%20O%27Neil%20-%20Resume.pdf`,
    );
    expect(dispositionFor('आशा - Resume.pdf')).toContain('filename="Resume.pdf"');
  });
});

describe('an address', () => {
  it('is made from the name', () => {
    expect(addressFromName('Asha Sample')).toBe('asha-sample');
    expect(addressFromName("Zoë D'Souza  Jr.")).toBe('zoe-dsouza-jr');
    expect(addressFromName('आशा')).toBe('');
    expect(addressFromName('Admin')).toBe('');
    expect(addressFromName('A'.repeat(90)).length).toBeLessThanOrEqual(35);
  });

  it('is refused when it is badly shaped or kept for us', () => {
    for (const good of ['asha', 'asha-sample', 'a1b', 'asha-2']) {
      expect(addressProblem(good), good).toBeNull();
    }
    for (const bad of [
      'as',
      'a'.repeat(41),
      'Asha',
      'asha--s',
      '-asha',
      'asha_s',
      'asha/s',
      '12345',
      'admin',
      'sign-in',
      'my-rolish',
      'rol-ish',
      'आशा',
    ]) {
      expect(addressProblem(bad), bad).not.toBeNull();
    }
  });
});
