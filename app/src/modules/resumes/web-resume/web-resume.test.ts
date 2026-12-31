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
import { jobKey, showcaseSchema } from '../showcase';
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
  changesOf,
  chartOf,
  companyKey,
  countsOf,
  cutFigure,
  finderOf,
  bestLineOf,
  highlightOf,
  isStock,
  largeLineOf,
  statedYears,
  withoutKnown,
  yearsApart,
  halvesOf,
  readDocument,
  shownOf,
  type WebArt,
  toAsk,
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

const PICTURE = '0123456789abcdef0123456789abcdef';
const SHOWCASE = showcaseSchema.parse({
  intro: 'I make paying simple.',
  stories: [
    {
      id: 'a1',
      title: 'Paid the same day',
      line: 'Shops waited four days.',
      problem: 'Shopkeepers sent every paper twice.',
      did: 'I sat with shopkeepers.',
      before: '4 days',
      after: '6 hours',
      measure: 'to a first payment',
      changed: 'They sell on day one.',
      next: 'Start with the paperwork.',
      pictures: [{ id: PICTURE, caption: 'A shop at noon' }],
      links: [{ text: 'The launch plan', href: 'https://files.example.test/plan.pdf' }],
    },
  ],
  good: [{ what: 'Interviews', proof: 'Forty shops in a month' }],
  how: [{ question: 'What do you do first?', answer: 'I go and watch.' }],
  video: 'https://www.youtube.com/watch?v=abc123',
});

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
/** A design may call these by a name of its own: "All work", "Career". */
const RENAMED = ['Summary', 'Experience', 'Projects', 'Skills'];
/** Every piece of text in a document, whole. */
function textsOf(value: unknown, key = ''): string[] {
  if (typeof value === 'string' && key === 'title' && RENAMED.includes(value)) return [];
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

  it('shows a photo and a logo only when it is given one', () => {
    expect(html(FULL, look)).not.toContain('<img');
    const [job] = readDocument(FULL).jobs!.items;
    const logos = { [companyKey(job!.company!)]: '/api/logos/abc' };
    const page = html(FULL, look, { photo: '/r/asha/photo?v=1', logos });
    expect(page).toContain('src="/r/asha/photo?v=1"');
    expect(page).toContain('content="https://example.test/r/asha/photo?v=1"');
    expect(page).toContain('src="/api/logos/abc"');
  });

  it('tells each story on a card and in full, with its pictures, links and result', () => {
    const page = html({ ...FULL, showcase: SHOWCASE }, look, { pictures: { [PICTURE]: '/p/1' } });
    const seen = wordsOf(page);
    for (const text of [
      'I make paying simple.',
      'Paid the same day',
      'Shops waited four days.',
      'I sat with shopkeepers.',
      'They sell on day one.',
      'Start with the paperwork.',
      'A shop at noon',
      'The launch plan',
      'Interviews',
      'Forty shops in a month',
      'What do you do first?',
      'I go and watch.',
    ])
      expect(seen).toContain(text);
    expect(page).toContain('src="/p/1"');
    expect(page).toContain('href="https://files.example.test/plan.pdf"');
    expect(page).toContain('href="https://www.youtube.com/watch?v=abc123"');
    expect(page).not.toContain('<iframe');
    // Without the script a story is open in the page, and its card leads to it.
    expect(page).toMatch(/<dialog[^>]*\sopen=""/);
    expect(page).toContain('href="#story-a1"');
    expect(page).toContain('id="story-a1"');
    expect(page.match(/<h1/g)).toHaveLength(1);
    expect(page.replace(/<script[^]*?<\/script>/, '')).not.toMatch(/\sstyle="|\son[a-z]+="/i);
  });

  it('tells the stories of a resume from before, in their own words', () => {
    const stories = [
      { title: 'The slow desk', problem: 'A long queue', action: 'Moved it', result: 'No queue' },
    ];
    const seen = wordsOf(html({ ...FULL, stories }, look));
    for (const text of Object.values(stories[0]!)) expect(seen).toContain(text);
  });

  it('has no empty place where nothing was added', () => {
    const page = html(FULL, look);
    expect(page).not.toMatch(/<dialog|<\w+[^>]* data-story|class="wr-video/);
    expect(wordsOf(page)).not.toMatch(/how i work|how asha works|good at|case stud|stories/i);
  });

  it('draws no picture it was not given a place for', () => {
    expect(html({ ...FULL, showcase: SHOWCASE }, look)).not.toContain('<img');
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
    const web = { design: 'data', palette: 'garden' };
    expect(resumeSettingsSchema.parse({ ...DEFAULT_SETTINGS, web }).web).toBeNull();
    expect(lookOf('data', 'garden')).toEqual({ design: 'data', palette: 'pine' });
    expect(lookOf('nothing')).toEqual({ design: 'professional', palette: 'navy' });
  });

  it.each([
    // The five of 30 December.
    ['profile', 'ink', 'professional', 'navy'],
    ['career', 'violet', 'data', 'plum'],
    ['cases', 'leaf', 'creative', 'olive'],
    ['brief', 'sky', 'data', 'blue'],
    ['document', 'wine', 'professional', 'wine'],
    // Those before them.
    ['tiles', 'night', 'data', 'pine'],
    ['editor', 'daylight', 'professional', 'navy'],
    ['metro', 'red', 'data', 'plum'],
    ['letterhead', 'wine', 'professional', 'wine'],
    ['feature', 'plum', 'creative', 'clay'],
    ['launch', 'sea', 'creative', 'olive'],
    ['index', 'field', 'data', 'pine'],
    ['timeline', 'coast', 'data', 'blue'],
    ['studio', 'night', 'professional', 'ink'],
    ['docs', 'moss', 'professional', 'green'],
    ['bento', 'peach', 'data', 'plum'],
    ['quiet', 'slate', 'professional', 'navy'],
    ['kite', 'basant', 'professional', 'wine'],
    ['numbers', 'press', 'creative', 'clay'],
    ['poster', 'jade', 'professional', 'green'],
    ['frontpage', 'white', 'creative', 'dusk'],
    ['grid', 'blue', 'data', 'blue'],
    ['print', 'indigo', 'professional', 'navy'],
  ])('reads the replaced look %s, %s as %s, %s', (design, palette, now, colour) => {
    const today = { design: now, palette: colour };
    const web = { design, palette };
    expect(resumeSettingsSchema.parse({ ...DEFAULT_SETTINGS, web }).web).toEqual(today);
    expect(publicContentSchema.parse({ document: FULL, accent: 'ink', web }).web).toEqual(today);
    expect(formerLooks(lookOf(now, colour))).toContainEqual(web);
  });

  it('keeps the colour of a page that never had a design', () => {
    expect(lookFromAccent('wine')).toEqual({ design: 'professional', palette: 'wine' });
    expect(lookFromAccent('plum')).toEqual({ design: 'professional', palette: 'ink' });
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

describe('what Data draws', () => {
  const jobsOf = (...points: string[]) =>
    readDocument(
      {
        ...bare(),
        sections: [
          {
            kind: 'experience',
            title: 'Experience',
            jobs: [
              { title: 'Lead', company: 'Sample', location: null, dates: '2020 to 2024', points },
            ],
          },
        ],
      },
      new Date('2026-12-29'),
    ).jobs!.items;

  it('names a change in the words of its own line', () => {
    const changes = changesOf(
      jobsOf('Reduced the average time to sell a vehicle from 34 days to 21 days'),
    );
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ name: 'Average time to sell a vehicle' });
  });
  it('draws no change where the line gives none', () => {
    expect(
      changesOf(jobsOf('Trained 40 store managers', 'Wrote the plan', 'Joined in 2019')),
    ).toEqual([]);
  });
  it('counts only what stands in a line, each thing once and at its largest', () => {
    const counts = countsOf(
      jobsOf(
        'Opened 14 stores',
        'Helped 12 stores move',
        'Led 9 engineers',
        'Top 10 sellers',
        'Served 14,000 shops',
      ),
    );
    expect(counts.map((one) => `${one.text} ${one.what}`)).toEqual(['14 stores', '9 engineers']);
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
  const page = previewResumeHtml(FULL, lookOf('data'), { nonce: null });
  expect(page).not.toContain('canonical');
  expect(page).toContain('/api/resume/pdf');
});

describe('what a reader asked for after the first three', () => {
  const NOW = new Date('2026-12-29');
  const jobAt = (
    title: string,
    dates: string,
    points: string[],
    company: string | null = 'Sample',
  ) => ({
    title,
    company,
    location: null,
    dates,
    points,
  });
  const resume = (
    jobs: ReturnType<typeof jobAt>[],
    summary?: string,
    title = 'Experience',
    more: Partial<ResumeDocument> = {},
  ) =>
    bare({
      sections: [
        ...(summary ? [{ kind: 'summary' as const, title: 'Summary', paragraphs: [summary] }] : []),
        { kind: 'experience' as const, title, jobs },
      ],
      ...more,
    });
  const THIN = resume(
    [
      jobAt('HR Executive', 'Aug 2023 to present', [
        'Handle end to end recruitment for shops',
        'Maintain attendance records of 340 employees',
        'Run the induction programme',
      ]),
      jobAt('HR Intern', 'Jan 2023 to Jul 2023', ['Screened resumes'], 'Other'),
    ],
    'HR executive looking for a challenging role where I can use my skills.',
  );
  const FRESHER = resume(
    [
      jobAt('Mess menu app', '2025', ['Shows the hostel menu, used by 180 students'], null),
      jobAt('Bus timings board', '2024', ['A screen at the college gate'], null),
    ],
    'I like building small tools that people use.',
    'Projects',
    { contact: [{ kind: 'city', text: 'Nagpur', href: null }] },
  );
  const inside = (page: string, name: string) =>
    new RegExp(`class="${name}[^"]*"[^>]*>([^]*?)</p>`).exec(page)?.[1]?.replace(/<[^>]+>/g, '');

  it.each([
    'HR executive looking for a challenging role in a growth oriented organisation.',
    'Seeking a position in a reputed company',
    'To obtain a responsible job where I can apply my knowledge',
    'Results-driven product leader with 7+ years of experience',
    'Result oriented and hard working professional',
  ])('knows "%s" for a stock opener', (text) => expect(isStock(text)).toBe(true));
  it.each([
    'I like building small tools that people around me use every day.',
    'Product manager in payments. Finds the step people give up on.',
    'Helps small shops to get paid the same day',
  ])('and "%s" for their own words', (text) => expect(isStock(text)).toBe(false));

  it('sets a line of their work large in place of an objective, word for word', () => {
    const doc = readDocument(THIN, NOW);
    expect(largeLineOf(doc, 200)).toEqual({
      text: 'Maintain attendance records of 340 employees',
      from: 'work',
    });
    // The one that is a figure on the first screen already is not said twice.
    // And a routine duty is never the sentence to be remembered by.
    expect(largeLineOf(doc, 200, doc.top!.line)).toBeNull();
    const page = html(THIN, lookOf('creative'));
    expect(page).not.toContain('class="cr-said');
    const stock = resume([jobAt('Manager', '2020', ['Ran it'])], 'Results-driven manager.');
    const read = html(stock, lookOf('creative'));
    expect(read).toContain('cr-say is-text');
    expect(/class="cr-more"[^]*?<\/div>/.exec(read)?.[0]).toContain('Results-driven manager.');
    // Without one figure, their own headline says more than any one line.
    const flat = resume(
      [jobAt('Manager', '2020 to present', ['Worked with the design team on the main screens'])],
      'Results-driven manager.',
      'Experience',
      { headline: 'Manager of shops, stock and the people in them' },
    );
    expect(largeLineOf(readDocument(flat, NOW), 200)?.from).toBe('headline');
    // A bare job title says nothing that is not under the name already.
    const titled = readDocument({ ...flat, headline: 'Manager' }, NOW);
    expect(largeLineOf(titled, 200)).toBeNull();
    const launched = resume(
      [jobAt('Manager', '2020 to present', ['Launched the first shop app'])],
      'Results-driven manager.',
    );
    expect(largeLineOf(readDocument(launched, NOW), 200)?.text).toBe('Launched the first shop app');
    expect(largeLineOf(readDocument(bare(), NOW), 200)).toBeNull();
  });

  it('fills the first screen of Creative without a photo, and leaves it alone with one', () => {
    const page = html(THIN, lookOf('creative'));
    const first = /class="cr-first"[^]*?<\/ul>/.exec(page)?.[0] ?? '';
    expect(wordsOf(first)).toMatch(/340 employees .*Sample 2023 to now Other 2023/);
    expect(html(THIN, lookOf('creative'), { photo: '/p' })).not.toContain('class="cr-first"');
    expect(wordsOf(html(FRESHER, lookOf('creative')))).toContain('Mess menu app 2025');
    expect(html(bare(), lookOf('creative'))).not.toContain('class="cr-first"');
  });

  it.each([
    [['Product manager with 7+ years of experience in payments'], '7+ years'],
    [[null, 'Over 8 years in retail.'], 'over 8 years'],
    [['Eight years in payments'], 'eight years'],
    [['Grew sales in the last 3 years in Pune'], null],
    [['Built a 5 year plan'], null],
    [['Manager'], null],
  ])('reads the years in %j as %s', (texts, years) => expect(statedYears(texts)).toBe(years));

  it('says their own years, and tells the editor when the dates give others', () => {
    const jobs = [
      jobAt('Lead', 'Jan 2020 to Dec 2024', ['Led']),
      jobAt('Analyst', 'Jan 2015 to Dec 2019', ['Did'], 'Other'),
    ];
    const said = resume(jobs, 'Manager with 7+ years of experience in shops.');
    expect(yearsApart(readDocument(said, NOW))).toEqual({ said: '7+ years', counted: '10 years' });
    const page = wordsOf(html(said, lookOf('data')));
    expect(page).toContain('Experience 7+ years');
    expect(page).toContain('The work, step by step');
    expect(page).not.toContain('10 years');
    const same = resume(jobs, 'Manager with 10 years of experience in shops.');
    expect(yearsApart(readDocument(same, NOW))).toBeNull();
    const none = resume(jobs);
    expect(yearsApart(readDocument(none, NOW))).toBeNull();
    // Dates too loose to be counted still say where the first job stands.
    const loose = (first: string) =>
      yearsApart(
        readDocument(
          resume(
            [jobAt('Lead', '2020 to 2024', ['Led']), jobAt('Clerk', first, ['Did'], 'Other')],
            'Manager with 7+ years of experience in shops.',
          ),
          NOW,
        ),
      );
    expect(loose('2011')).toEqual({ said: '7+ years', counted: null, since: 2011 });
    expect(loose('2016')).toBeNull();
    expect(wordsOf(html(none, lookOf('data')))).toContain('10 years of work, step by step');
  });

  it('folds an older job to its best line, and every line is in the page', () => {
    const points = ['Wrote the notes', 'Cut the wait from 9 days to 2 days', 'Ran the desk'];
    const page = html(
      resume([
        jobAt('Lead', '2022 to 2024', points),
        jobAt('Clerk', '2020 to 2022', points, 'Other'),
        jobAt('Intern', '2019', ['One', 'Two'], 'Third'),
      ]),
      lookOf('professional'),
    );
    expect(page.match(/is-older/g)?.filter(Boolean).length).toBeGreaterThan(0);
    expect(page.match(/data-more=""/g)).toHaveLength(1);
    expect(page).toContain('Show all 3 points');
    expect(/class="is-best"[^>]*>([^]*?)<\/li>/.exec(page)?.[1]).toContain('9 days to 2 days');
    expect(bestLineOf(readDocument(THIN, NOW).jobs!.items[1]!)?.text).toBe('Screened resumes');
  });

  it('lifts the best figure where nothing can be drawn, and says the city once', () => {
    const doc = readDocument(FRESHER, NOW);
    expect(highlightOf(doc.top!)).toMatchObject({
      figure: '180',
      label: 'students use the Mess menu app',
    });
    const page = html(FRESHER, lookOf('data'));
    expect(page).toContain('class="da-top is-on-phone"');
    expect(page).toContain('da-all is-cards');
    expect(wordsOf(page)).not.toContain('Based in');
    // The same beside a career that is drawn, and its line stands in its step like the others.
    const thin = html(THIN, lookOf('data'));
    expect(thin).toContain('class="da-top"');
    expect(thin).toContain('da-climb is-2');
    const climb = /da-climb is-2[^]*?<\/section>/.exec(thin)?.[0] ?? '';
    expect(climb).toContain('HR Executive');
    expect(wordsOf(climb)).toContain('Maintain attendance records of 340 employees');
    // With a photo there, the drawing says it.
    expect(html(THIN, lookOf('data'), { photo: '/p' })).not.toContain('class="da-top"');
  });

  it('opens Professional with the best figure, and says nothing twice beside it', () => {
    const page = html(THIN, lookOf('professional'));
    expect(inside(page, 'pr-figure')).toBe('340');
    expect(inside(page, 'pr-came')).toBe('Maintain attendance records of 340 employees');
    expect(html(THIN, lookOf('professional'), { photo: '/p' })).not.toContain('class="pr-opens');
    const first = (doc: ResumeDocument) =>
      wordsOf(
        /class="pr-first[^]*?<\/header>|class="pr-first[^]*?<section/.exec(
          html(doc, lookOf('professional')),
        )?.[0] ?? '',
      );
    const skilled = first({
      ...THIN,
      sections: [
        ...THIN.sections,
        {
          kind: 'skills',
          title: 'Skills',
          skills: ['Recruitment', 'Excel', 'Payroll', 'Tally'],
        },
      ],
    });
    expect(skilled).toMatch(/Skills Recruitment, \w+, \w+/);
    const studied = first({
      ...FRESHER,
      sections: [
        ...FRESHER.sections,
        {
          kind: 'education',
          title: 'Education',
          entries: [
            { title: 'B.Tech, Computer Science', place: 'Sample Institute', dates: '2026' },
          ],
        },
      ],
    });
    // Among the dated rows on a wide screen, among the facts on a phone, and never in both.
    expect(studied.split('B.Tech')).toHaveLength(3);
  });

  it('never repeats a figure in the words under it', () => {
    const result = (text: string) =>
      highlightOf(readDocument(resume([jobAt('Lead', '2022 to 2024', [text])]), NOW).top!);
    expect(result('Maintain attendance records of 340 employees')).toMatchObject({
      figure: '340',
      unit: 'employees',
      label: 'Attendance records',
    });
    // These words cannot be cut out as they stand: the line stays whole, and the figure stands alone.
    const line = 'Ran the weekly rota with 45 drivers in two cities';
    expect(result(line)).toMatchObject({ figure: '45', unit: null, label: line });
  });

  it('puts a short summary under the name, an objective after the work, a long one in its part', () => {
    const jobs = [jobAt('Lead', '2020 to 2024', ['Led the shop'])];
    const places = (summary: string, design: 'professional' | 'data') => {
      const page = html(resume(jobs, summary), lookOf(design));
      return {
        hasPart: />Summary<\/h\d>/.test(page),
        isAfter: page.lastIndexOf(summary) > page.lastIndexOf('Led the shop'),
        times: page.split(`>${summary}<`).length - 1,
      };
    };
    for (const design of ['professional', 'data'] as const) {
      expect(places('Runs shops where people like to work.', design)).toEqual({
        hasPart: false,
        isAfter: false,
        times: 1,
      });
      expect(places('Looking for a role in a large shop.', design)).toMatchObject({
        hasPart: true,
        isAfter: true,
      });
      expect(
        places(`Runs shops. ${'Knows the trade well. '.repeat(8)}`.trim(), design).hasPart,
      ).toBe(true);
    }
  });

  it('offers a search only from ten lines of work', () => {
    const lines = (count: number) =>
      html(
        resume([
          jobAt(
            'Lead',
            '2020 to 2024',
            Array.from({ length: count }, (_, i) => `Did ${i}`),
          ),
        ]),
        lookOf('data'),
      );
    expect(lines(9)).not.toMatch(/type="search"|lines of work/);
    expect(lines(10)).toMatch(/type="search"/);
  });

  const TITLED = (headline: string, points = ['Worked with the design team', 'Wrote the plan']) =>
    resume(
      [
        jobAt('Product Manager', '2022 to present', points, 'Kestrel'),
        jobAt('Analyst', '2020 to 2022', points, 'Paperplane'),
        jobAt('Analyst', '2018 to 2020', points, 'Bluebasket'),
        jobAt('Trainee', '2016 to 2018', points, 'Northwind'),
        jobAt('Intern', '2015', points, 'Oakline'),
      ],
      undefined,
      'Experience',
      { headline },
    );
  it.each([
    [
      'Product Manager with 7+ years of experience in marketplaces, payments and growth',
      'Marketplaces, payments and growth',
    ],
    ['product manager, with 7+ years across retail and food', 'Retail and food'],
    // Another title, other words between, or nothing to follow: the line stays whole.
    ['Senior Product Manager with 7+ years of experience in payments', null],
    ['Product Manager with 7+ years of experience building payments', null],
    ['Product Manager and engineer with 7+ years of experience in payments', null],
    ['Product Manager with 7+ years of experience', null],
  ])('cuts from "%s" only what stands beside it', (headline, rest) => {
    const doc = readDocument(TITLED(headline), NOW);
    expect(doc.worked).toBe('7+ years');
    expect(withoutKnown(doc, headline)).toBe(rest ?? headline);
    // Other years beside it: nothing is cut.
    expect(withoutKnown({ ...doc, worked: '9 years' }, headline)).toBe(headline);
    expect(withoutKnown({ ...doc, now: null }, headline)).toBe(headline);
  });

  it('opens without a figure with their own words and up to four employers', () => {
    const headline = 'Product Manager with 7+ years of experience in marketplaces and growth';
    const doc = TITLED(headline);
    expect(inside(html(doc, lookOf('professional')), 'pr-quote')).toBe('Marketplaces and growth');
    const data = html(doc, lookOf('data'));
    expect(inside(data, 'da-say')).toBe('Marketplaces and growth');
    expect(/class="da-beside"[^]*?<\/ul>/.exec(data)?.[0].match(/<li/g)).toHaveLength(4);
    const creative = html(doc, lookOf('creative'));
    expect(inside(creative, 'cr-beside')).toBe('Marketplaces and growth');
    // One job more than that list holds is shown itself: a row to say so would take its place.
    expect(/class="cr-first"[^]*?<\/ul>/.exec(creative)?.[0].match(/<li/g)).toHaveLength(5);
    // That page shows the years nowhere else, so they are kept.
    expect(wordsOf(creative)).toContain('7+ years of experience');
    // A job title alone is never the large line: it stands under the name.
    const titled = TITLED('Product Manager');
    expect(html(titled, lookOf('data'))).not.toContain('class="da-say');
    expect(html(titled, lookOf('creative'))).not.toContain('class="cr-beside');
    // With a photo there is no empty side.
    for (const design of ['data', 'creative'] as const)
      expect(html(doc, lookOf(design), { photo: '/p' })).not.toMatch(/class="(?:da|cr)-beside/);
  });

  it('shows before a first job the project with the figure large, and the study once', () => {
    const studied = {
      ...FRESHER,
      sections: [
        ...FRESHER.sections,
        {
          kind: 'education' as const,
          title: 'Education',
          entries: [{ title: 'B.Tech', place: 'Sample Institute', dates: '2022 to 2026' }],
        },
        { kind: 'skills' as const, title: 'Skills', skills: ['React', 'Python'] },
      ],
    };
    const page = html(studied, lookOf('data'));
    // The rows beside the name on a wide screen, projects then degree, and the degree in its part.
    expect(wordsOf(/class="da-beside"[^]*?<\/ul>/.exec(page)?.[0] ?? '')).toMatch(
      /tools that people use\. Mess menu app 2025 Bus timings board 2024 B\.Tech 2022 to 2026/,
    );
    expect(page.split('B.Tech')).toHaveLength(3);
    expect(page.split('React, Python')).toHaveLength(2);
    expect(page).toContain('has-large is-2');
    expect(inside(page, 'da-large')).toBe('180 students');
    // Beside the name the same figure stands only on a phone, where the cards are further down.
    expect(page).toContain('da-top is-on-phone');
    expect(/<nav[^]*?<\/nav>/.exec(page)?.[0]).toMatch(/Projects/);
    expect(page).not.toContain('All work');
  });

  it('puts an objective after the career in Creative, and lines of two jobs into their steps', () => {
    const creative = html(THIN, lookOf('creative'));
    expect(creative.indexOf('looking for a challenging')).toBeGreaterThan(
      creative.indexOf('Run the induction programme'),
    );
    expect(creative).not.toContain('class="cr-say');
    // More than three lines in a job: the first of them stand in the step, the rest in "All work".
    const longer = resume([
      jobAt('Lead', '2022 to 2024', ['One', 'Two', 'Three', 'Four']),
      jobAt('Clerk', '2020 to 2022', ['Five'], 'Other'),
    ]);
    const page = html(longer, lookOf('data'));
    const steps = page.match(/class="da-did"[^]*?<small/g) ?? [];
    expect(steps.map((step) => /One|Five/.test(step))).toEqual([true, true]);
    expect(page).toContain('Press a step');
    expect(page).toContain('>All work<');
    expect(html(TITLED('Product Manager'), lookOf('data'))).not.toContain('class="da-did"');
  });

  it('tells a short career in its steps alone in Data, every line of it once', () => {
    const page = html(THIN, lookOf('data'));
    expect(page).not.toMatch(/All work|Press a step|data-job=|data-to="work"/);
    for (const line of [
      'Handle end to end recruitment for shops',
      'Maintain attendance records of 340 employees',
      'Run the induction programme',
      'Screened resumes',
    ])
      expect(wordsOf(page).split(line)).toHaveLength(2);
    // One job is a step of its own, without a word on how steps are read.
    const one = wordsOf(html(resume([jobAt('Lead', '2020 to 2024', ['Led'])]), lookOf('data')));
    expect(one).toContain('Led');
    expect(one).not.toMatch(/step by step|Wider means|All work/);
    // Projects beside such a career keep their own part, under their own name.
    const built = html(
      {
        ...THIN,
        sections: [
          ...THIN.sections,
          {
            kind: 'experience',
            title: 'Projects',
            jobs: [jobAt('Rota app', '2024', ['Built it'], null)],
          },
        ],
      },
      lookOf('data'),
    );
    expect(built).toContain('Built it');
    expect(/<nav[^]*?<\/nav>/.exec(built)?.[0]).toContain('>Projects<');
    expect(built).not.toContain('All work');
  });

  it.each(WEB_DESIGNS)('ends %s on white when nobody can be written to', (design) => {
    const alone = html({ ...THIN, contact: [] }, lookOf(design));
    expect(alone).toMatch(/<footer class="wr-plain">.*Made with/);
    expect(alone).not.toMatch(/class="(?:da|pr|cr)-end"/);
    const known = html(
      {
        ...THIN,
        contact: [{ kind: 'email', text: 'a@example.test', href: 'mailto:a@example.test' }],
      },
      lookOf(design),
    );
    expect(known).toMatch(/class="(?:da|pr|cr)-end"/);
    expect(known).not.toContain('class="wr-plain"');
  });

  it('says how many jobs came before those in the opening list, and goes to them', () => {
    const many = (count: number) =>
      resume(
        Array.from({ length: count }, (_, i) =>
          jobAt('Manager', `${2024 - i} to ${2025 - i}`, ['Ran the desk'], `Shop ${i}`),
        ),
        undefined,
        'Experience',
        { headline: 'Runs shops where people like to work' },
      );
    const row = (count: number, design: 'professional' | 'creative') =>
      /<li class="is-more">([^]*?)<\/li>/.exec(html(many(count), lookOf(design)))?.[1] ?? null;
    for (const [design, shown] of [
      ['professional', 5],
      ['creative', 4],
    ] as const) {
      const page = html(many(10), lookOf(design));
      expect(wordsOf(row(10, design)!)).toContain(`${10 - shown} earlier jobs`);
      expect(row(10, design)).toContain('<svg');
      expect(row(10, design)).toContain('data-to="jobs"');
      expect(page).toContain('data-part="jobs"');
      expect(row(shown, design)).toBeNull();
      expect(row(shown + 1, design)).toBeNull();
    }
  });

  it('asks for a figure about the latest job, and only where there is none', () => {
    const flat = readDocument(TITLED('Product Manager'), NOW);
    expect(toAsk(flat, null)).toEqual({
      key: jobKey({ title: 'Product Manager', company: 'Kestrel' }),
      name: 'Product Manager, Kestrel',
      line: 'Worked with the design team',
      hasFigure: false,
    });
    // The job they answered for stays the one that is asked about.
    const other = jobKey({ title: 'Trainee', company: 'Northwind' });
    expect(toAsk(flat, other)?.name).toBe('Trainee, Northwind');
    expect(toAsk(flat, 'gone | gone')?.name).toBe('Product Manager, Kestrel');
    expect(toAsk(readDocument(THIN, NOW), null)?.hasFigure).toBe(true);
    expect(toAsk(readDocument(FRESHER, NOW), null)).toMatchObject({
      name: 'Mess menu app',
      hasFigure: true,
    });
    expect(toAsk(readDocument(bare(), NOW), null)).toBeNull();
    for (const design of WEB_DESIGNS)
      expect(html(TITLED('Product Manager'), lookOf(design))).not.toContain('How many people used');
  });

  it('gives a letter that hangs down its room', () => {
    const named = (name: string) =>
      /<h1[^>]*>/.exec(html({ ...THIN, name }, lookOf('creative')))?.[0];
    expect(named('Priya Nair')).toContain('has-low');
    expect(named('Rahul Joshi')).toContain('has-j');
    expect(named('Rohan Kulkarni')).toBe('<h1>');
  });
});
