import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GET as getFont } from '@/app/(public)/web-fonts/[file]/route';
import { previewResumeHtml, publicResumeHtml } from '../public-html';
import {
  DEFAULT_SETTINGS,
  publicContentSchema,
  resumeSettingsSchema,
  type ResumeDocument,
} from '../types';
import {
  DESIGN,
  designsFor,
  formerLooks,
  lookFromAccent,
  lookOf,
  roleFrom,
  WEB_DESIGNS,
  WEB_ROLES,
} from './designs';
import { webFont } from './fonts';
import {
  chartOf,
  companyKey,
  cutFigure,
  finderOf,
  halvesOf,
  readDocument,
  shownOf,
  type WebArt,
} from './read';

const FULL: ResumeDocument = {
  name: 'Asha Sample',
  headline: 'Product manager, payments',
  contact: [
    { kind: 'email', text: 'asha.sample@example.test', href: 'mailto:asha.sample@example.test' },
    { kind: 'city', text: 'Bengaluru', href: null },
  ],
  sections: [
    {
      kind: 'summary',
      title: 'Summary',
      paragraphs: ['Product manager in payments. Finds the step people give up on.', 'Likes maps.'],
    },
    {
      kind: 'experience',
      title: 'Experience',
      jobs: [
        {
          title: 'Senior Product Manager',
          company: 'Lantern Labs',
          location: 'Pune',
          dates: 'Mar 2022 to present',
          points: [
            'Cut drop-off from 31% to 22% in two quarters',
            'Grew orders to ₹4.2 crore a month',
            'Writes the weekly note',
          ],
        },
        {
          title: 'Analyst',
          company: 'Paper Boat Works',
          location: null,
          dates: 'Jul 2016 to Feb 2019',
          points: ['Served 14,000 shops', 'Built the first dashboard'],
        },
      ],
    },
    {
      kind: 'experience',
      title: 'Projects',
      jobs: [
        {
          title: 'Shop ledger',
          company: 'example.test/ledger',
          location: null,
          dates: '2023',
          points: ['Works without a connection'],
        },
      ],
    },
    {
      kind: 'education',
      title: 'Education',
      entries: [
        { title: 'B.Tech, Computer Science', place: 'Example Institute', dates: '2012 to 2016' },
      ],
    },
    { kind: 'skills', title: 'Skills', skills: ['SQL', 'Pricing', 'R&D'] },
    { kind: 'text', title: 'Languages', lines: ['English, Hindi'] },
  ],
};
const bare = (change: Partial<ResumeDocument> = {}): ResumeDocument => ({
  name: 'Ravi',
  headline: null,
  contact: [],
  sections: [],
  ...change,
});
const EXTREMES: Record<string, ResumeDocument> = {
  'a name alone': bare(),
  'a name in Hindi': bare({ name: 'आशा कुलकर्णी' }),
  'one very long name': bare({ name: 'Venkatanarasimharajuvaripeta Krishnamoorthy' }),
  'one job, no dates, no figures': bare({
    sections: [
      {
        kind: 'experience',
        title: 'Experience',
        jobs: [
          { title: 'Clerk', company: 'Sample', location: null, dates: null, points: ['Files'] },
        ],
      },
    ],
  }),
  'twelve jobs and sixty skills': bare({
    sections: [
      {
        kind: 'experience',
        title: 'Experience',
        jobs: Array.from({ length: 12 }, (_, at) => ({
          title: `Role ${at}`,
          company: `Company ${at}`,
          location: 'Chennai',
          dates: `Apr ${2024 - at} to Mar ${2025 - at}`,
          points: Array.from({ length: 8 }, (__, line) => `Line ${at}-${line} saved 12% more`),
        })),
      },
      { kind: 'skills', title: 'Skills', skills: Array.from({ length: 60 }, (_, at) => `S-${at}`) },
    ],
  }),
};

const html = (document: ResumeDocument, look: ReturnType<typeof lookOf>, art: WebArt = {}) =>
  publicResumeHtml(
    { document, look, isListed: false, art },
    { url: 'https://example.test/r/asha', nonce: 'n1' },
  );
/** What a reader sees: no style sheet, no tags, one space between words. */
const wordsOf = (page: string) =>
  page
    .replace(/<(style|script)[^]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ');
/** Every piece of text in a document, whole. */
function textsOf(value: unknown, key = ''): string[] {
  if (typeof value === 'string') return ['kind', 'href', 'dates'].includes(key) ? [] : [value];
  if (Array.isArray(value)) return value.flatMap((item) => textsOf(item, key));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([name, item]) => textsOf(item, name));
  return [];
}
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}%₹&]+/gu, '');

describe.each(WEB_DESIGNS)('the design "%s"', (design) => {
  const look = lookOf(design);

  it('shows everything in the resume', () => {
    const seen = plain(wordsOf(html(FULL, look)));
    for (const text of textsOf(FULL)) {
      // The summary may be set in two sizes: each sentence is still there.
      for (const sentence of text.split(/(?<=\.)\s/)) expect(seen).toContain(plain(sentence));
    }
  });

  it('is one plain document: our one script, no style attribute, one h1, nothing from elsewhere', () => {
    const page = html(FULL, look);
    expect(page.match(/<script/g)).toHaveLength(1);
    expect(page).toContain('<script nonce="n1">');
    expect(page.replace(/<script[^]*?<\/script>/, '')).not.toMatch(
      /\sstyle="|\son[a-z]+="|javascript:/i,
    );
    expect(page.match(/<h1/g)).toHaveLength(1);
    expect(page).not.toMatch(/url\(\s*["']?(?:https?:)?\/\//);
    expect(page).not.toMatch(/@import/);
    expect(page).toContain('href="https://example.test/r/asha/resume.pdf"');
  });

  it('writes what a person typed as text and never as HTML', () => {
    const nasty = '<img src=x onerror=alert(1)>"\'';
    const page = html(
      {
        ...FULL,
        name: nasty,
        headline: nasty,
        sections: [
          { kind: 'summary', title: 'Summary', paragraphs: [nasty] },
          {
            kind: 'experience',
            title: 'Experience',
            jobs: [
              { title: nasty, company: nasty, location: nasty, dates: nasty, points: [nasty] },
            ],
          },
          { kind: 'skills', title: 'Skills', skills: [nasty] },
        ],
      },
      look,
    );
    expect(page).not.toContain('<img');
  });

  it('waits for no script to show anything', () => {
    // Only the script hides a part, so without it the whole page is there.
    const [markup] = html(FULL, look).split('<script');
    expect(markup).not.toContain('is-live"');
    expect(markup).not.toMatch(/class="[^"]*\bwr-wait\b/);
  });

  it('says what they look for only when they wrote it', () => {
    const note = 'Product roles in Pune, from March';
    expect(wordsOf(html({ ...FULL, note }, look))).toContain(note);
    expect(wordsOf(html(FULL, look))).not.toMatch(/looking for/i);
  });

  it('has a contact line only when the document has one', () => {
    expect(html(FULL, look)).toContain('mailto:asha.sample@example.test');
    expect(html({ ...FULL, contact: [] }, look)).not.toContain('asha.sample@example.test');
  });

  it('shows a photo and a logo only when it is given one, and initials without', () => {
    expect(html(FULL, look)).not.toContain('<img');
    const [job] = readDocument(FULL).jobs!.items;
    const logos = { [companyKey(job!.company!)]: '/api/logos/abc' };
    const page = html(FULL, look, { photo: '/r/asha/photo?v=1', logos });
    expect(page).toContain('src="/r/asha/photo?v=1"');
    expect(page).toContain('content="https://example.test/r/asha/photo?v=1"');
    expect(page).toContain('src="/api/logos/abc"');
  });

  it.each(Object.entries(EXTREMES))('holds up with %s', (_, document) => {
    const seen = plain(wordsOf(html(document, look)));
    for (const text of textsOf(document)) expect(seen).toContain(plain(text));
    expect(seen).not.toMatch(/undefined|null|nan/);
  });

  it('has a class for each palette and stays under 250 KB with its letters', () => {
    const css = readFileSync(
      path.join(process.cwd(), 'src/modules/resumes/web-resume', `${design}.css`),
      'utf8',
    );
    for (const palette of DESIGN[design].palettes.slice(1)) {
      expect(css).toContain(`.wr-${design}-${palette.id}`);
    }
    const files = new Set([...css.matchAll(/\/web-fonts\/([\w.-]+)/g)].map(([, name]) => name!));
    const letters = [...files].map((name) => webFont(name)?.length ?? Number.NaN);
    const total = letters.reduce((sum, size) => sum + size, Buffer.byteLength(html(FULL, look)));
    expect(total).toBeLessThan(250_000);
  });
});

describe('what was stored before there were designs', () => {
  it('still opens, and settings keep every other choice', () => {
    const { web: _, ...old } = DEFAULT_SETTINGS;
    expect(resumeSettingsSchema.parse(old).web).toBeNull();
    const kept = resumeSettingsSchema.parse({
      ...old,
      format: 'classic',
      web: { design: 'gone', palette: 'x' },
    });
    expect(kept).toMatchObject({ format: 'classic', web: null });
    expect(publicContentSchema.parse({ document: FULL, accent: 'navy' }).web).toBeNull();
  });

  it('takes no palette from another design', () => {
    const web = { design: 'brief', palette: 'garden' };
    expect(resumeSettingsSchema.parse({ ...DEFAULT_SETTINGS, web }).web).toBeNull();
    expect(lookOf('brief', 'garden')).toEqual({ design: 'brief', palette: 'sky' });
    expect(lookOf('nothing')).toEqual({ design: 'document', palette: 'ink' });
  });

  it.each([
    ['tiles', 'night', 'brief', 'slate'],
    ['editor', 'daylight', 'profile', 'ink'],
    ['metro', 'red', 'career', 'violet'],
    ['letterhead', 'wine', 'document', 'wine'],
    ['feature', 'plum', 'cases', 'plum'],
    ['launch', 'sea', 'cases', 'leaf'],
    ['index', 'field', 'brief', 'sage'],
    ['timeline', 'coast', 'career', 'harbour'],
    ['studio', 'night', 'profile', 'night'],
    ['docs', 'moss', 'profile', 'pine'],
    ['bento', 'peach', 'brief', 'rose'],
    ['quiet', 'slate', 'document', 'navy'],
    ['kite', 'basant', 'profile', 'clay'],
    ['numbers', 'press', 'cases', 'signal'],
  ])('reads the replaced look %s, %s as %s, %s', (design, palette, now, colour) => {
    const today = { design: now, palette: colour };
    const web = { design, palette };
    expect(resumeSettingsSchema.parse({ ...DEFAULT_SETTINGS, web }).web).toEqual(today);
    expect(publicContentSchema.parse({ document: FULL, accent: 'ink', web }).web).toEqual(today);
    expect(formerLooks(lookOf(now, colour))).toContainEqual(web);
  });

  it('keeps the colour of a page that never had a design', () => {
    expect(lookFromAccent('wine')).toEqual({ design: 'document', palette: 'wine' });
    expect(lookFromAccent('plum')).toEqual({ design: 'document', palette: 'ink' });
  });
});

describe('which design for whom', () => {
  it('has at least two designs for every kind of work, and all of them in every order', () => {
    for (const role of WEB_ROLES) {
      expect(
        WEB_DESIGNS.filter((design) => DESIGN[design].roles.includes(role)).length,
      ).toBeGreaterThan(1);
      expect([...designsFor(role)].sort()).toEqual([...WEB_DESIGNS].sort());
    }
  });
  it.each([
    ['Senior Product Manager', 'product'],
    ['Backend Engineer', 'tech'],
    ['Computer science student', 'first_job'],
    ['VP, Sales', 'leadership'],
    ['Accounts assistant', 'business'],
    [null, 'business'],
  ])('reads "%s" as %s', (headline, role) => expect(roleFrom(headline)).toBe(role));
});

describe('figures', () => {
  it.each([
    ['Cut drop-off from 31% to 22% in two quarters', '31% to 22%'],
    ['Grew orders to ₹4.2 crore a month', '₹4.2 crore'],
    ['Built the first dashboard', null],
    ['Joined in 2019', null],
  ])('cuts from "%s": %s', (line, figure) => expect(cutFigure(line)).toBe(figure));

  it('gives every line of every job once, in its own words', () => {
    const doc = readDocument(FULL, new Date('2026-12-29'));
    expect(doc.jobs?.items.map((job) => job.lines.map((line) => line.text))).toEqual([
      [
        'Cut drop-off from 31% to 22% in two quarters',
        'Grew orders to ₹4.2 crore a month',
        'Writes the weekly note',
      ],
      ['Served 14,000 shops', 'Built the first dashboard'],
    ]);
  });
});

describe('a skill and what proves it', () => {
  it.each([
    ['SQL', 'Wrote the SQL behind it', true],
    ['Go', 'Services in Go on Kafka', true],
    // A common word is the skill only when it is written as one.
    ['Go', 'Helped people go home', false],
    ['Java', 'Moved it to JavaScript', false],
    ['Mentoring', 'Mentored 5 engineers', true],
  ])('%s in "%s": %s', (skill, line, isThere) => {
    expect(finderOf(skill)(line) !== null).toBe(isThere);
  });
  it('names only the jobs whose own lines say it, and keeps the rest as said', () => {
    const doc = readDocument(
      {
        ...FULL,
        sections: FULL.sections.map((section) =>
          section.kind === 'skills' ? { ...section, skills: ['Dashboards', 'Pricing'] } : section,
        ),
      },
      new Date('2026-12-29'),
    );
    expect(doc.skills?.proven.map((skill) => skill.name)).toEqual(['Dashboards']);
    expect(doc.skills?.others).toEqual(['Pricing']);
  });
});

it('a line is parted only where the person said how', () => {
  const read = (text: string) => halvesOf({ id: 'a', text, figure: cutFigure(text), shows: [] });
  expect(read('Cut the wait by 38% by moving the desk')).toEqual({
    came: 'Cut the wait by 38%',
    did: 'by moving the desk',
  });
  expect(read('Served 14,000 shops')).toBeNull();
});

describe('a small chart of a figure', () => {
  const drawn = (text: string) => {
    const figure = cutFigure(text);
    return figure && chartOf({ figure, text });
  };
  it.each([
    ['Cut drop-off from 31% to 22%', { kind: 'change', from: 31, to: 22, unit: '%' }],
    ['Cut the monthly bill by 38%', { kind: 'fell', by: 38 }],
  ])('draws "%s"', (text, chart) => expect(drawn(text)).toEqual(chart));
  it.each([
    'Closed a loan of ₹4 crore',
    'Trained 40 store managers',
    // Up or down is not said, so it is not guessed.
    'Moved 12% of the traffic',
    'From 3 days to 4 hours',
  ])('leaves "%s" as a number', (text) => expect(drawn(text)).toBeNull());
});

describe('a figure in large type', () => {
  const shown = (text: string) => shownOf({ id: 'a', text, figure: cutFigure(text), shows: [] });

  it('takes the figure out of the line only where what is left is still a sentence', () => {
    expect(shown('Cut drop-off from 31% to 22% in two quarters.')).toMatchObject({
      from: '31%',
      main: '22%',
      words: 'Cut drop-off in two quarters.',
    });
    expect(shown('Moved annual plans from 18% to 27% of new sign-ups.')?.words).toBe(
      'Moved annual plans from 18% to 27% of new sign-ups.',
    );
  });
});

describe('the letters', () => {
  it('are kept by the browser for good, and nothing else can be read', async () => {
    const ask = (file: string) =>
      getFont(new Request('http://localhost/'), { params: Promise.resolve({ file }) });
    const good = await ask('geist.1.woff2');
    expect(good.status).toBe(200);
    expect(good.headers.get('cache-control')).toContain('immutable');
    for (const bad of ['../read.ts', 'geist-OFL.txt', '..%2Fread.ts', '']) {
      expect((await ask(bad)).status).toBe(404);
    }
  });
});

it('a preview is not an address anybody could be sent to', () => {
  const page = previewResumeHtml(FULL, lookOf('brief'), { nonce: null });
  expect(page).not.toContain('canonical');
  expect(page).toContain('/api/resume/pdf');
});
