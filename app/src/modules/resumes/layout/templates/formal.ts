import {
  bullets,
  comma,
  contactRuns,
  headOf,
  item,
  lineRun,
  others,
  part,
  section,
  spokenLine,
  studyItem,
  titleFirst,
  where,
  type Skin,
} from '../blocks';
import { strongest, without, type Facts } from '../facts';
import { edge, kitOf } from '../kit';
import { readVerb, thirdPerson } from '../../review/verbs';
import type { Layout, Node, TextNode } from '../types';

/** Leadership, universities, licensed work, government, employers abroad, and the short forms. */

/** Section names stand in the margin; a statement, the posts as a table, results, then the detail. */
export function leader(f: Facts, scale: number): Layout {
  const k = kitOf('serif', 10.4, 1.45, scale);
  const margin = 104 as const;
  const skin: Skin = {
    k,
    heading: () => k.stack([]),
    head: 0,
    item: 11,
    line: 2.5,
    job: (job) => titleFirst(skin, job, 11.2),
  };
  const best = strongest(f.jobs, 4);
  const hasBest = best.length > 1;
  const jobs = hasBest ? without(f.jobs, best) : f.jobs;
  const row = (title: string, body: Node | null, name: string) =>
    body
      ? k.stack(
          [
            k.cols(
              [
                [
                  margin,
                  k.t(title, { size: 10.8, weight: 700, ink: 'accent' }, { role: 'heading' }),
                ],
                ['fill', body],
              ],
              { gap: 18 },
            ),
          ],
          { pad: [11, 0, 0, 0], line: { top: edge(0.75) }, part: name, kind: name },
        )
      : null;
  const list = (lines: string[]) =>
    lines.length > 0 ? k.stack(bullets(skin, lines), { gap: 2.5 }) : null;
  return {
    name: f.name,
    pad: [k.spaced(52), 52, k.spaced(44), 52],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(f.name, { size: 30, weight: 700, leading: 1.1 }, { role: 'title', spot: 'name' }),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 13.2, ink: 'accent' },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
              f.contact.length > 0
                ? k.t(
                    contactRuns(f.contact, '   '),
                    { size: 9.6, ink: 'soft' },
                    { spot: 'contact' },
                  )
                : null,
            ],
            { gap: 4, part: 'contact', pad: [0, 0, 6, 0] },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text, { size: 14, leading: 1.45 })),
                { gap: 5, part: 'summary', kind: 'summary', pad: [0, 0, 6, 0] },
              )
            : null,
          row(
            'Posts held',
            f.jobs.length > 1
              ? k.table({
                  widths: ['fill', 112, 104],
                  grid: 'rows',
                  pad: [4, 0],
                  rows: f.jobs.map((job) => [
                    k.t(job.title, { weight: 600 }),
                    k.t(job.company ?? ''),
                    k.t(job.dates ?? '', { ink: 'mute', align: 'right' }),
                  ]),
                })
              : null,
            'experience',
          ),
          row(
            'Selected results',
            hasBest
              ? k.stack(
                  best.map((line) =>
                    k.stack([
                      k.t([lineRun(line.text)], { size: 11.6, weight: 600, leading: 1.35 }),
                      k.t(line.from, { size: 9.6, ink: 'mute' }),
                    ]),
                  ),
                  { gap: 8 },
                )
              : null,
            'experience',
          ),
          ...jobs
            .filter((job) => f.jobs.length < 2 || job.points.length > 0)
            .map((job, index) =>
              row(
                index === 0 ? 'Career' : ' ',
                k.stack(
                  [
                    k.t(
                      [{ text: job.title, weight: 700, size: k.sized(11.2), spot: 'job' }],
                      {},
                      { role: 'sub', end: job.dates ? [{ text: job.dates, ink: 'mute' }] : null },
                    ),
                    comma(job.company, job.location)
                      ? k.t(comma(job.company, job.location), { ink: 'soft' })
                      : null,
                    ...bullets(skin, job.points),
                  ],
                  { gap: 2.5 },
                ),
                'experience',
              ),
            ),
          row('Boards and duties', list(f.special.responsibilities), 'extras'),
          row('Recognition', list(f.achievements), 'extras'),
          row('Projects', f.projects.length > 0 ? part(skin, f, 'projects') : null, 'projects'),
          row(
            'Education',
            f.studies.length > 0
              ? k.stack(
                  f.studies.map((one) => studyItem(skin, one).first),
                  { gap: 6 },
                )
              : null,
            'education',
          ),
          row('Strengths', f.skills.length > 0 ? k.t(f.skills.join(', ')) : null, 'skills'),
          row('Certificates', list(f.certificates), 'extras'),
          row('Publications', list(f.special.publications), 'extras'),
          row('Teaching', list(f.special.teaching), 'extras'),
          row('Clients', list(f.special.clients), 'extras'),
          row(
            'Licences',
            f.special.licences.length > 0
              ? list(f.special.licences.map((one) => comma(one.name, one.issuer)))
              : null,
            'extras',
          ),
          row('Languages', f.languages.length > 0 ? k.t(spokenLine(f.languages)) : null, 'extras'),
        ],
        { gap: 13 },
      ),
    ],
  };
}

/** "Cut costs by 9%" said of somebody: "cut costs by 9%". Null when it opens with no verb. */
export function saidOf(line: string, isNow: boolean): string | null {
  const [first = '', ...rest] = line.split(' ');
  const verb = readVerb(first);
  // "Moved 14,000 merchants": no verb on the list, and plainly one in the past.
  if (!verb) {
    return /^[A-Z][a-z]{2,}ed$/.test(first)
      ? [first.toLowerCase(), ...rest].join(' ').replace(/\.$/, '')
      : null;
  }
  if (verb.form !== 'past' && verb.form !== 'base' && verb.form !== 's') return null;
  const word = verb.form === 'base' && isNow ? thirdPerson(verb.base) : first.toLowerCase();
  if (verb.form === 'base' && !isNow) return null;
  return [word, ...rest].join(' ').replace(/\.$/, '');
}

/** One page of prose about them, in the third person, for a speaker page, a board or a proposal. */
export function biography(f: Facts, scale: number): Layout {
  const k = kitOf('book', 12, 1.55, scale);
  const [given = ''] = f.name.split(' ');
  const short = given.replaceAll('.', '').length > 2 ? given : f.name;
  const story = (job: Facts['jobs'][number], index: number): TextNode => {
    const at = comma(job.company, job.location);
    const dates = job.dates?.replace(/ to present$/, '') ?? null;
    const place = at ? ` at ${at}` : '';
    const opening = job.isCurrent
      ? `${index === 0 ? f.name : short} is ${job.title}${place}${dates ? `, since ${dates}` : ''}. `
      : `${short} was ${job.title}${place}${dates ? (dates.includes(' to ') ? ` from ${dates}` : ` in ${dates}`) : ''}. `;
    const said = job.points.map((line) => saidOf(line, job.isCurrent));
    const done = said.filter((line) => line !== null);
    const plain = job.points.filter((_, at_) => said[at_] === null);
    const list =
      done.length > 1 ? `${done.slice(0, -1).join('; ')}; and ${done.at(-1)}` : (done[0] ?? '');
    const text = [
      list ? `There, ${short} ${list}.` : '',
      ...plain.map((line) => (/[.!?]$/.test(line) ? line : `${line}.`)),
    ]
      .filter(Boolean)
      .join(' ');
    return k.t([{ text: opening }, { text }]);
  };
  const studied = f.studies.map((one) => comma(one.title, one.place, one.dates)).join('; ');
  const facts: [string, string][] = [
    ['Studied', studied],
    ['Known for', f.skills.slice(0, 8).join(', ')],
    ['Recognition', [...f.achievements, ...f.special.responsibilities].join('; ')],
    ['Certificates', f.certificates.join('; ')],
    ['Published', f.special.publications.join('; ')],
    ['Projects', f.projects.map((one) => comma(one.title, one.dates)).join('; ')],
    ['Languages', spokenLine(f.languages)],
  ];
  return {
    name: f.name,
    pad: [k.spaced(64), 80, k.spaced(48), 80],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: 36, align: 'centre', leading: 1.1 },
                { role: 'title', spot: 'name' },
              ),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 13.2, isItalic: true, align: 'centre', ink: 'accent' },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
            ],
            { gap: 4, part: 'contact', pad: [0, 0, 12, 0], line: { bottom: edge(0.75, 'accent') } },
          ),
          f.jobs.length > 0
            ? k.stack(f.jobs.map(story), { gap: 9, part: 'experience', kind: 'experience' })
            : null,
          f.summary.length > 0
            ? k.stack(
                [
                  k.t(
                    `In ${short}’s words`,
                    { size: 10.8, isCaps: true, ink: 'accent' },
                    { role: 'heading' },
                  ),
                  ...f.summary.map((text) => k.t(text, { isItalic: true })),
                ],
                {
                  gap: 4,
                  part: 'summary',
                  kind: 'summary',
                  pad: [0, 0, 0, 16],
                  line: { left: edge(1.5, 'accent') },
                },
              )
            : null,
          k.stack(
            facts
              .map(([title, text]) => [title, text.replace(/\.(?=;|$)/g, '')] as const)
              .filter(([, text]) => text)
              .map(([title, text]) =>
                k.t([{ text: `${title}: `, weight: 700 }, { text }], { size: 10.8, leading: 1.4 }),
              ),
            { gap: 3, part: 'extras', kind: 'text' },
          ),
          f.contact.length > 0
            ? k.t(
                contactRuns(f.contact, '  ·  '),
                { size: 10.4, align: 'centre', ink: 'soft' },
                { spot: 'contact' },
              )
            : null,
        ],
        { gap: 16 },
      ),
    ],
  };
}

/** Complete, not short: posts, study, numbered publications, teaching. As many pages as it needs. */
export function academic(f: Facts, scale: number): Layout {
  const k = kitOf('book', 11.2, 1.35, scale);
  const gutter = 84 as const;
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 13.2, weight: 700 }, { role: 'heading' }),
    head: 5,
    item: 7,
    line: 2,
    job: (job) =>
      item(
        k.cols(
          [
            [gutter, k.t(job.dates ?? '', { size: 10 })],
            [
              'fill',
              k.stack(
                [
                  k.t(
                    [
                      { text: job.title, weight: 700, spot: 'job' },
                      ...(comma(job.company, job.location)
                        ? [{ text: `, ${comma(job.company, job.location)}` }]
                        : []),
                    ],
                    {},
                    { role: 'sub' },
                  ),
                  ...job.points.map((text) => k.t([lineRun(text)])),
                ],
                { gap: 2 },
              ),
            ],
          ],
          { gap: 14 },
        ),
      ),
  };
  const { special } = f;
  const numbered = (lines: string[]) =>
    lines.map((text, index) => item(k.t(text, {}, { mark: `${index + 1}.` })));
  return {
    name: f.name,
    pad: [k.spaced(56), 60, k.spaced(52), 60],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t('Curriculum vitae', { size: 10.8, isCaps: true, ink: 'mute' }),
              k.t(
                f.name,
                { size: 25, weight: 700, leading: 1.15 },
                { role: 'title', spot: 'name' },
              ),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 12, isItalic: true },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
              ...f.contact.map((one) =>
                k.t(
                  [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                  { size: 10.4 },
                  { spot: 'contact' },
                ),
              ),
            ],
            { gap: 1, part: 'contact' },
          ),
          special.research.trim()
            ? section(skin, 'Research interests', [item(k.t(special.research))], 'extras', 'text')
            : null,
          section(
            skin,
            'Education',
            f.studies.map((one) =>
              item(
                k.cols(
                  [
                    [gutter, k.t(one.dates ?? '', { size: 10 })],
                    [
                      'fill',
                      k.stack([
                        k.t(one.title, { weight: 700 }, { role: 'sub' }),
                        where(one.place, one.marks) ? k.t(where(one.place, one.marks)) : null,
                      ]),
                    ],
                  ],
                  { gap: 14 },
                ),
              ),
            ),
            'education',
          ),
          part(skin, f, 'jobs', 'Appointments'),
          section(
            { ...skin, item: 4 },
            'Publications',
            numbered(special.publications),
            'extras',
            'text',
          ),
          section(
            { ...skin, item: 3 },
            'Teaching',
            special.teaching.map((text) => item(k.t(text))),
            'extras',
            'text',
          ),
          section(
            { ...skin, item: 3 },
            'Awards and grants',
            f.achievements.map((text) => item(k.t(text))),
            'extras',
            'text',
          ),
          section(
            { ...skin, item: 3 },
            'Service',
            special.responsibilities.map((text) => item(k.t(text))),
            'extras',
            'text',
          ),
          others(skin, f, [
            'summary',
            'jobs',
            'studies',
            'publications',
            'teaching',
            'achievements',
            'responsibilities',
          ]),
          part(skin, f, 'summary', 'Statement'),
        ],
        { gap: 15 },
      ),
    ],
  };
}

/** For nurses, teachers, pilots, accountants: the licence is read before anything else. */
export function licence(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.4, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 12.6, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 6,
    item: 9,
    line: 2,
    job: (job) => titleFirst(skin, job),
  };
  const { licences } = f.special;
  const head = (text: string) => k.t(text, { size: 8.8, weight: 700, ink: 'accent' });
  const has = {
    number: licences.some((one) => one.number.trim()),
    until: licences.some((one) => one.until.trim()),
  };
  return {
    name: f.name,
    pad: [k.spaced(38), 42, k.spaced(36), 42],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: 23, weight: 700, leading: 1.15 },
                { role: 'title', spot: 'name', end: null },
              ),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 11.6, ink: 'soft' },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
              f.contact.length > 0
                ? k.t(
                    contactRuns(f.contact, '   '),
                    { size: 9.2, ink: 'soft' },
                    { spot: 'contact' },
                  )
                : null,
            ],
            { gap: 2, part: 'contact' },
          ),
          licences.length > 0
            ? k.stack(
                [
                  k.t(
                    'Licences and registrations',
                    { size: 12.6, weight: 700, ink: 'accent' },
                    { role: 'heading' },
                  ),
                  k.table({
                    widths: [
                      'fill',
                      ...(has.number ? ([104] as const) : []),
                      144,
                      ...(has.until ? ([80] as const) : []),
                    ],
                    head: [
                      head('Licence'),
                      ...(has.number ? [head('Number')] : []),
                      head('Issued by'),
                      ...(has.until ? [head('Valid until')] : []),
                    ],
                    grid: 'rows',
                    pad: [4, 5],
                    rows: licences.map((one) => [
                      k.t(one.name, { weight: 700 }),
                      ...(has.number ? [k.t(one.number)] : []),
                      k.t(one.issuer),
                      ...(has.until ? [k.t(one.until, { weight: 600 })] : []),
                    ]),
                  }),
                ],
                {
                  gap: 6,
                  fill: 'wash',
                  pad: [12, 14, 10, 14],
                  isWhole: true,
                  part: 'extras',
                  kind: 'text',
                },
              )
            : null,
          part(
            skin,
            f,
            'certificates',
            licences.length > 0 ? 'Training' : 'Certificates and training',
          ),
          f.summary.length > 0 ? part(skin, f, 'summary', 'About me') : null,
          section(
            skin,
            'Places I have worked',
            f.jobs.length > 0
              ? [
                  item(
                    k.table({
                      widths: [152, 'fill'],
                      grid: 'rows',
                      pad: [7, 0],
                      rows: f.jobs.map((job) => [
                        k.stack([
                          k.t(job.company ?? job.title, { weight: 700, size: 10.4 }),
                          job.location ? k.t(job.location, { ink: 'soft' }) : null,
                          job.dates ? k.t(job.dates, { ink: 'mute', size: 8.8 }) : null,
                        ]),
                        k.stack(
                          [
                            k.t(
                              [{ text: job.title, weight: 700, spot: 'job' }],
                              {},
                              { role: 'sub' },
                            ),
                            ...bullets(skin, job.points),
                          ],
                          { gap: 2 },
                        ),
                      ]),
                    }),
                  ),
                ]
              : [],
            'experience',
          ),
          part(skin, f, 'studies'),
          part(skin, f, 'skills', 'What I am trained to do'),
          others(skin, f, ['summary', 'jobs', 'studies', 'skills', 'certificates', 'licences']),
        ],
        { gap: 15 },
      ),
    ],
  };
}

/** The numbered form of a government application: particulars, qualifications, posts in order. */
export function biodata(f: Facts, scale: number): Layout {
  const k = kitOf('times', 10.8, 1.3, scale);
  const { personal, schooling } = f.special;
  let number = 0;
  const next = () => {
    number += 1;
    return `${number}.`;
  };
  const particulars: [string, string][] = [
    ['Name', f.name],
    ['Present post', f.headline ?? f.jobs[0]?.title ?? ''],
    ['Date of birth', personal.born],
    ['Nationality', personal.nationality],
    ['Address for reply', f.contact.map((one) => one.text).join(', ')],
    ['Languages', spokenLine(f.languages)],
  ];
  const head = (text: string) => k.t(text, { weight: 700, size: 10 });
  const block = (title: string, body: Node | null, name: string, kind = name) => {
    if (!body) return null;
    const [start, more] = headOf(body);
    const heading = k.t([{ text: title, weight: 700 }], {}, { mark: next(), role: 'heading' });
    return k.stack([k.stack([heading, start], { gap: 4, isWhole: true }), more], {
      part: name,
      kind,
    });
  };
  const lines = (list: string[]) =>
    list.length > 0
      ? k.stack(
          list.map((text, index) =>
            k.t(text, {}, { mark: `(${'abcdefghijklmnopqrstuvwxyz'[index] ?? '-'})` }),
          ),
          { gap: 2 },
        )
      : null;
  const exams = [
    ...f.studies.map((one) => [one.title, one.place ?? '', one.dates ?? '', one.marks ?? '']),
    ...schooling.map((row) => [row.exam, row.board, row.year, row.marks]),
  ];
  const inOrder = [...f.jobs].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  const filled = particulars.filter(([, text]) => text.trim());
  return {
    name: f.name,
    pad: [k.spaced(44), 48, k.spaced(44), 48],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.t('Bio-data', { size: 16, weight: 700, align: 'centre', isCaps: true }, {}),
          k.table({
            widths: [26, 144, 'fill'],
            grid: 'box',
            pad: [4, 6],
            part: 'contact',
            rows: filled.map(([title, text], index) => [
              k.t(next()),
              k.t(title, { weight: 700 }),
              k.t(
                text,
                {},
                index === 0
                  ? { role: 'title', spot: 'name' }
                  : title === 'Address for reply'
                    ? { spot: 'contact' }
                    : title === 'Present post'
                      ? { spot: 'headline' }
                      : {},
              ),
            ]),
          }),
          block(
            'Educational qualifications',
            exams.length > 0
              ? k.table({
                  widths: ['fill', 180, 80, 66],
                  head: [
                    head('Examination'),
                    head('University or board'),
                    head('Year'),
                    head('Marks'),
                  ],
                  headFill: 'tint',
                  grid: 'box',
                  pad: [3, 6],
                  rows: exams.map((row) => row.map((text) => k.t(text))),
                })
              : null,
            'education',
          ),
          block(
            'Details of employment, in order of time',
            inOrder.length > 0
              ? k.table({
                  widths: [112, 104, 66, 'fill'],
                  head: [
                    head('Office'),
                    head('Post held'),
                    head('Period'),
                    head('Nature of duties'),
                  ],
                  headFill: 'tint',
                  grid: 'box',
                  pad: [4, 6],
                  rows: inOrder.map((job) => [
                    k.t(comma(job.company, job.location)),
                    k.t([{ text: job.title, spot: 'job' }]),
                    k.t(job.dates ?? '', { size: 10 }),
                    k.stack(
                      job.points.map((text) => k.t([lineRun(text)])),
                      { gap: 3 },
                    ),
                  ]),
                })
              : null,
            'experience',
          ),
          block(
            'Licences and registrations',
            lines(
              f.special.licences.map((one) => comma(one.name, one.number, one.issuer, one.until)),
            ),
            'extras',
            'text',
          ),
          block('Training and certificates', lines(f.certificates), 'extras', 'text'),
          block('Awards and achievements', lines(f.achievements), 'extras', 'text'),
          block('Publications', lines(f.special.publications), 'extras', 'text'),
          block(
            'Responsibilities held',
            lines([...f.special.responsibilities, ...f.special.teaching, ...f.special.clients]),
            'extras',
            'text',
          ),
          block(
            'Projects',
            lines(
              f.projects.map((one) =>
                [comma(one.title, one.dates), one.link?.text, ...one.points]
                  .filter(Boolean)
                  .join('. '),
              ),
            ),
            'projects',
            'text',
          ),
          block(
            'Skills relevant to the post',
            f.skills.length > 0 ? k.t(f.skills.join(', ')) : null,
            'skills',
          ),
          block(
            'Other information',
            f.summary.length > 0 ? k.stack(f.summary.map((text) => k.t(text))) : null,
            'summary',
          ),
          k.stack(
            [
              k.t('I declare that what is written above is true to the best of my knowledge.'),
              k.cols(
                [
                  ['fill', k.stack([k.t('Place:'), k.t('Date:')], { gap: 6 })],
                  [
                    190,
                    k.stack(
                      [
                        k.t(' '),
                        k.stack([k.t('Signature', { align: 'centre' })], {
                          pad: [3, 0, 0, 0],
                          line: { top: edge(0.75, 'ink') },
                        }),
                      ],
                      { gap: 6 },
                    ),
                  ],
                ],
                { gap: 20 },
              ),
            ],
            { gap: 12, isWhole: true, pad: [6, 0, 0, 0] },
          ),
        ],
        { gap: 11 },
      ),
    ],
  };
}

const LEVEL =
  /\b(native|mother tongue|first language|fluent|professional|advanced|intermediate|basic|beginner|conversational|working|[abc][12])\b/i;

/** Labels on the left of a line, facts on the right, languages in a table with their level. */
export function european(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.4, scale);
  const label = 136 as const;
  const skin: Skin = {
    k,
    heading: () => k.stack([]),
    head: 0,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job),
  };
  const row = (left: Node, right: Node, isLast = false, name = 'extras', kind = name) =>
    k.cols(
      [
        [label, left],
        [
          'fill',
          k.stack([right], {
            pad: [0, 0, isLast ? 14 : 9, 14],
            line: { left: edge(0.75, 'accent') },
            part: name,
            kind,
          }),
        ],
      ],
      { gap: 12, align: 'stretch' },
    );
  const small = (text: string) => k.t(text, { size: 9.2, align: 'right', ink: 'soft' });
  const block = (title: string, rows: [string, Node][], name: string, kind = name) => {
    const [first, ...more] = rows.map(([left, right], index) =>
      row(small(left), right, index === rows.length - 1, name, kind),
    );
    if (!first) return null;
    const heading = k.cols(
      [
        [
          label,
          k.t(
            title,
            { size: 10.4, weight: 700, align: 'right', ink: 'accent' },
            { role: 'heading' },
          ),
        ],
        [
          'fill',
          k.stack([k.stack([], { line: { top: edge(1.5, 'accent') } })], { pad: [7, 0, 0, 0] }),
        ],
      ],
      { gap: 12 },
    );
    return k.stack([k.stack([heading, first], { gap: 3, isWhole: true }), ...more]);
  };
  const { personal } = f.special;
  const about: [string, string][] = [
    ...f.contact.map(
      (one) =>
        [{ city: 'Lives in', email: 'Email', phone: 'Phone', link: 'Web' }[one.kind], one.text] as [
          string,
          string,
        ],
    ),
    ['Nationality', personal.nationality],
    ['Date of birth', personal.born],
    ['Permission to work', personal.visa],
    ['Driving licence', personal.driving],
  ];
  const spoken = f.languages.map((line) => {
    const level = LEVEL.exec(line)?.[0] ?? '';
    const name = level
      ? line
          .replace(level, '')
          .replace(/[\s,:()-]+$/g, '')
          .trim()
      : line;
    return name ? { name, level } : { name: line, level: '' };
  });
  const list = (lines: string[]) => k.stack(bullets(skin, lines), { gap: 2 });
  return {
    name: f.name,
    pad: [k.spaced(40), 40, k.spaced(36), 32],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.cols(
            [
              [
                label,
                f.hasPhoto
                  ? k.stack([{ t: 'photo', w: 84 }], { pad: [0, 0, 0, 52] })
                  : k.t('Curriculum vitae', {
                      size: 11.6,
                      align: 'right',
                      ink: 'accent',
                      weight: 700,
                    }),
              ],
              [
                'fill',
                k.stack(
                  [
                    k.t(
                      f.name,
                      { size: 23, weight: 700, leading: 1.15 },
                      { role: 'title', spot: 'name' },
                    ),
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 11.6, ink: 'soft' },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : null,
                    k.stack(
                      about
                        .filter(([, text]) => text.trim())
                        .map(([title, text]) =>
                          k.t(
                            [{ text: `${title}: `, ink: 'mute' }, { text }],
                            {},
                            { spot: 'contact' },
                          ),
                        ),
                      { pad: [5, 0, 0, 0] },
                    ),
                  ],
                  { pad: [0, 0, 0, 14], part: 'contact' },
                ),
              ],
            ],
            { gap: 12 },
          ),
          k.stack(
            [
              block(
                'About me',
                f.summary.length > 0
                  ? [
                      [
                        ' ',
                        k.stack(
                          f.summary.map((text) => k.t(text)),
                          { gap: 3 },
                        ),
                      ],
                    ]
                  : [],
                'summary',
              ),
              block(
                'Work experience',
                f.jobs.map((job) => [
                  job.dates ?? ' ',
                  k.stack(
                    [
                      k.t(
                        [{ text: job.title, weight: 700, size: k.sized(10.8), spot: 'job' }],
                        {},
                        { role: 'sub' },
                      ),
                      comma(job.company, job.location)
                        ? k.t(comma(job.company, job.location), { ink: 'accent' })
                        : null,
                      ...bullets(skin, job.points),
                    ],
                    { gap: 2 },
                  ),
                ]),
                'experience',
              ),
              block(
                'Education and training',
                f.studies.map((one) => [
                  one.dates ?? ' ',
                  k.stack([
                    k.t(one.title, { weight: 700, size: 10.8 }, { role: 'sub' }),
                    where(one.place, one.marks)
                      ? k.t(where(one.place, one.marks), { ink: 'accent' })
                      : null,
                  ]),
                ]),
                'education',
              ),
              block(
                'Languages',
                spoken.length > 0
                  ? [
                      [
                        ' ',
                        k.table({
                          widths: ['fill', 'fill'],
                          head: [
                            k.t('Language', { weight: 700, size: 9.2 }),
                            k.t('Level', { weight: 700, size: 9.2 }),
                          ],
                          headFill: 'wash',
                          grid: 'box',
                          pad: [3, 7],
                          rows: spoken.map((one) => [k.t(one.name), k.t(one.level)]),
                        }),
                      ],
                    ]
                  : [],
                'extras',
                'text',
              ),
              block(
                'Skills',
                f.skills.length > 0 ? [[' ', k.t(f.skills.join('  |  '))]] : [],
                'skills',
              ),
              block(
                'Projects',
                f.projects.map((one) => [
                  one.dates ?? ' ',
                  k.stack(
                    [
                      k.t(one.title, { weight: 700 }, { role: 'sub' }),
                      one.link
                        ? k.t([{ text: one.link.text, href: one.link.href }], { ink: 'accent' })
                        : null,
                      ...bullets(skin, one.points),
                    ],
                    { gap: 2 },
                  ),
                ]),
                'projects',
                'text',
              ),
              ...(
                [
                  ['Responsibilities', f.special.responsibilities],
                  ['Awards', f.achievements],
                  ['Publications', f.special.publications],
                  ['Teaching', f.special.teaching],
                  ['Clients', f.special.clients],
                  [
                    'Licences',
                    f.special.licences.map((one) =>
                      comma(one.name, one.number, one.issuer, one.until),
                    ),
                  ],
                  ['Certificates', f.certificates],
                ] as [string, string[]][]
              ).map(([title, items]) =>
                block(title, items.length > 0 ? [[' ', list(items)]] : [], 'extras', 'text'),
              ),
            ],
            { gap: 4 },
          ),
        ],
        { gap: 14 },
      ),
    ],
  };
}

/** What employers in the Gulf look for first: photo, nationality and visa in a panel on top. */
export function gulf(f: Facts, scale: number): Layout {
  const k = kitOf('office', 10.8, 1.32, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.stack(
        [k.t(title, { size: 12.6, weight: 700, ink: 'accent', leading: 1 }, { role: 'heading' })],
        {
          fill: 'wash',
          pad: [5, 8, 5, 8],
          line: { left: edge(4, 'accent') },
        },
      ),
    head: 6,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job, 11.6),
  };
  const { personal } = f.special;
  const details: [string, string][] = (
    [
      ['Nationality', personal.nationality],
      ['Visa', personal.visa],
      ['Date of birth', personal.born],
      ['Driving licence', personal.driving],
      ['Languages', spokenLine(f.languages)],
      ...f.contact.map((one) => [
        { city: 'Lives in', email: 'Email', phone: 'Phone', link: 'Web' }[one.kind],
        one.text,
      ]),
    ] as [string, string][]
  ).filter(([, text]) => text.trim());
  const pairs: Node[] = [];
  const pair = ([title, text]: [string, string]) =>
    k.t(
      [{ text: `${title}: `, weight: 700 }, { text }],
      { size: 10.4 },
      title === 'Email' || title === 'Phone' ? { spot: 'contact' } : {},
    );
  for (let at = 0; at < details.length; at += 2) {
    const [one, two] = [details[at], details[at + 1]];
    if (one)
      pairs.push(
        k.cols(
          [
            ['fill', pair(one)],
            ['fill', two ? pair(two) : k.t(' ')],
          ],
          { gap: 12 },
        ),
      );
  }
  return {
    name: f.name,
    pad: [k.spaced(36), 42, k.spaced(36), 42],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.cols(
            [
              [
                'fill',
                k.stack(
                  [
                    k.t(
                      f.name,
                      { size: 27, weight: 700, leading: 1.1 },
                      { role: 'title', spot: 'name' },
                    ),
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 13.2, ink: 'accent', weight: 700 },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : null,
                    pairs.length > 0
                      ? k.stack(pairs, {
                          gap: 4,
                          pad: [9, 0, 0, 0],
                          line: { top: edge(2, 'accent') },
                        })
                      : null,
                  ],
                  { gap: 8, part: 'contact' },
                ),
              ],
              f.hasPhoto ? [96, { t: 'photo', w: 96 }] : null,
            ],
            { gap: 18 },
          ),
          part(skin, f, 'summary', 'Career summary'),
          f.skills.length > 0 ? part(skin, f, 'skills', 'Key skills') : null,
          part(skin, f, 'jobs', 'Employment history'),
          part(skin, f, 'studies', 'Qualifications'),
          others(skin, f, ['summary', 'jobs', 'studies', 'skills', 'languages']),
        ],
        { gap: 13 },
      ),
    ],
  };
}

/** Half a minute's reading, to hand over at a meeting. It leaves most of the career out on purpose. */
export function handbill(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 11.2, 1.5, scale);
  const found = strongest(f.jobs, 3, true);
  const best = found.length > 0 ? found : [];
  const reach = f.contact.filter((one) => one.kind !== 'city');
  const label = (text: string) =>
    k.t(text, { size: 11.2, weight: 700, ink: 'accent' }, { role: 'heading' });
  const been = [...new Set(f.jobs.map((job) => job.company ?? job.title))].slice(0, 5);
  return {
    name: f.name,
    pad: [k.spaced(56), 56, k.spaced(48), 56],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: 16, weight: 700, ink: 'accent' },
                { role: 'title', spot: 'name' },
              ),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 33, weight: 700, leading: 1.1 },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
            ],
            { gap: 10, part: 'contact' },
          ),
          f.summary[0]
            ? k.stack([k.t(f.summary[0], { size: 14, leading: 1.5 })], {
                part: 'summary',
                kind: 'summary',
              })
            : null,
          best.length > 0
            ? k.stack(
                best.map((line) =>
                  k.cols(
                    [
                      [
                        190,
                        k.t(line.figure ?? '', {
                          size: (line.figure ?? '').length > 12 ? 21 : 30,
                          weight: 700,
                          ink: 'accent',
                          leading: 1.05,
                        }),
                      ],
                      [
                        'fill',
                        k.stack([
                          k.t([lineRun(line.text)], { size: 11.6 }),
                          k.t(line.from, { size: 10, ink: 'mute' }),
                        ]),
                      ],
                    ],
                    { gap: 18, align: 'middle' },
                  ),
                ),
                {
                  gap: 16,
                  pad: [18, 0, 18, 0],
                  line: { top: edge(1), bottom: edge(1) },
                  part: 'experience',
                  kind: 'results',
                },
              )
            : null,
          k.cols(
            [
              f.skills.length > 0
                ? [
                    'fill',
                    k.stack(
                      [
                        label('Ask me about'),
                        k.stack(f.skills.slice(0, 6).map((name) => k.t(name, { size: 12 }))),
                      ],
                      { gap: 5, part: 'skills', kind: 'skills' },
                    ),
                  ]
                : null,
              been.length > 0
                ? [
                    'fill',
                    k.stack(
                      [
                        label('I have worked at'),
                        k.stack(been.map((name) => k.t(name, { size: 12 }))),
                      ],
                      { gap: 5, part: 'experience', kind: 'text' },
                    ),
                  ]
                : null,
              f.special.next.trim()
                ? [
                    'fill',
                    k.stack([label('I would like to meet'), k.t(f.special.next, { size: 12 })], {
                      gap: 5,
                      part: 'extras',
                      kind: 'text',
                    }),
                  ]
                : null,
            ],
            { gap: 24 },
          ),
          f.contact.length > 0
            ? k.stack(
                [
                  k.t('Let us talk', { size: 16, weight: 700, ink: 'white' }, { role: 'heading' }),
                  ...Array.from({ length: Math.ceil(reach.length / 2) }, (_, row) =>
                    k.cols(
                      [reach[row * 2], reach[row * 2 + 1]].map((one) => [
                        'fill',
                        one
                          ? k.t(
                              [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                              { size: 12.6, ink: 'white' },
                              { spot: 'contact' },
                            )
                          : k.stack([]),
                      ]),
                      { gap: 16 },
                    ),
                  ),
                ],
                { gap: 4, fill: 'accent', pad: [18, 22, 18, 22], part: 'contact', isWhole: true },
              )
            : null,
        ],
        { gap: 26 },
      ),
    ],
  };
}

/** A letter on the first page and the resume on the next, as one file. */
export function letter(f: Facts, scale: number): Layout {
  const k = kitOf('serif', 10, 1.4, scale);
  const l = kitOf('serif', 12, 1.55, 1);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.stack([k.t(title, { size: 12, weight: 700, ink: 'accent' }, { role: 'heading' })], {
        pad: [0, 0, 2, 0],
        line: { bottom: edge(0.75) },
      }),
    head: 5,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job, 10.8),
  };
  const { to, body } = f.special.letter;
  const typed = body
    .split(/\r?\n+/)
    .map((text) => text.trim())
    .filter(Boolean);
  const best = strongest(f.jobs, 3);
  const top = (kit: typeof k, isLarge: boolean) =>
    kit.stack(
      [
        kit.t(
          f.name,
          { size: isLarge ? 25 : 19.5, weight: 700, ink: 'accent', leading: 1.15 },
          isLarge ? { role: 'title', spot: 'name' } : {},
        ),
        f.headline
          ? kit.t(
              f.headline,
              { size: isLarge ? 12.6 : 10.8, ink: 'soft' },
              isLarge ? { role: 'subtitle', spot: 'headline' } : {},
            )
          : null,
        f.contact.length > 0
          ? kit.t(
              contactRuns(f.contact, '  ·  '),
              { size: 9.6, ink: 'soft' },
              isLarge ? { spot: 'contact' } : {},
            )
          : null,
      ],
      {
        gap: 2,
        pad: [0, 0, 10, 0],
        line: { bottom: edge(2, 'accent') },
        ...(isLarge ? { part: 'contact' } : {}),
      },
    );
  return {
    name: f.name,
    pad: [48, 56, 44, 56],
    base: k.base,
    sheets: [
      l.stack(
        [
          top(l, true),
          f.aim
            ? l.t([{ text: 'About: ', weight: 700 }, { text: `${f.aim.title}, ${f.aim.company}` }])
            : null,
          l.t(
            to.trim()
              ? `Dear ${to
                  .trim()
                  .replace(/^dear\s+/i, '')
                  .replace(/,$/, '')},`
              : 'Dear hiring manager,',
          ),
          ...(typed.length > 0
            ? typed.map((text) => l.t(text))
            : [
                ...f.summary.map((text) => l.t(text)),
                best.length > 0
                  ? l.stack(
                      [
                        l.t('A few things I have done that may matter to you:'),
                        ...best.map((line) =>
                          l.t([lineRun(line.text), { text: ` (${line.from})` }], {}, { mark: '•' }),
                        ),
                      ],
                      { gap: 5 },
                    )
                  : null,
                l.t('My resume is on the next page. I would be glad to talk.'),
              ]),
          l.stack([l.t('Yours sincerely,'), l.t(f.name, { weight: 700 })], { gap: 6 }),
        ],
        { gap: 14 },
      ),
      k.stack(
        [
          top(k, false),
          typed.length > 0 ? part(skin, f, 'summary') : null,
          part(skin, f, 'jobs'),
          others(skin, f, ['summary', 'jobs']),
        ],
        { gap: 13 },
      ),
    ],
  };
}
