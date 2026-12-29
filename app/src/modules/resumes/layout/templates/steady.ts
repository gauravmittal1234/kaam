import type { Facts, FactJob, FactStudy } from '../facts';
import { proofOf, strongest, without } from '../facts';
import {
  bullets,
  contactRuns,
  employerFirst,
  item,
  lineRun,
  others,
  part,
  section,
  spokenLine,
  titleFirst,
  where,
  type Item,
  type Skin,
} from '../blocks';
import { edge, kitOf } from '../kit';
import type { Layout, Node } from '../types';
import { isListed, speaksOf } from '../../review/skills';

/** For a steady career: jobs lead, and each page puts something else beside or before them. */

/** One column, newest first, plain headings over a thin rule. The one everybody can read. */
export function classic(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 10, 1.4, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.stack([k.t(title, { size: 11.6, weight: 700, ink: 'accent' }, { role: 'heading' })], {
        pad: [0, 0, 3, 0],
        line: { bottom: edge(0.75) },
      }),
    head: 6,
    item: 9,
    line: 2.5,
    job: (job) => titleFirst(skin, job, 10.8),
  };
  return {
    name: f.name,
    pad: [k.spaced(42), 44, k.spaced(40), 44],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: 23, weight: 700, ink: 'accent', leading: 1.2 },
                { role: 'title', spot: 'name' },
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
                    { size: 9.6, ink: 'soft' },
                    { spot: 'contact' },
                  )
                : null,
            ],
            { gap: 2, part: 'contact' },
          ),
          part(skin, f, 'summary'),
          part(skin, f, 'jobs'),
          part(skin, f, 'projects'),
          others(skin, f, ['summary', 'jobs', 'projects']),
        ],
        { gap: 14 },
      ),
    ],
  };
}

/** Centred, in bookish letters, study first, employer and place on one line, title under it. */
export function harvard(f: Facts, scale: number): Layout {
  const k = kitOf('times', 11, 1.25, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.t(title, { size: 11.6, weight: 700, align: 'centre' }, { role: 'heading' }),
    head: 2,
    item: 7,
    line: 1.5,
    job: (job) => employerFirst(skin, job),
  };
  const run = (label: string, text: string) =>
    text ? k.t([{ text: `${label}: `, weight: 700 }, { text }]) : null;
  const more = [
    run('Skills', f.skills.join(', ')),
    run('Languages', spokenLine(f.languages)),
    run('Certificates', f.certificates.join('; ')),
  ].filter((node) => node !== null);
  return {
    name: f.name,
    pad: [k.spaced(48), 56, k.spaced(44), 56],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: 19.5, weight: 700, align: 'centre', leading: 1.2 },
                { role: 'title', spot: 'name' },
              ),
              k.stack(
                [
                  f.contact.length > 0
                    ? k.t(
                        contactRuns(f.contact, '  •  '),
                        { size: 10.4, align: 'centre' },
                        { spot: 'contact' },
                      )
                    : null,
                ],
                {
                  pad: [3, 0, 0, 0],
                  line: { top: edge(1, 'ink') },
                },
              ),
            ],
            { gap: 4, part: 'contact' },
          ),
          section(
            skin,
            'Education',
            f.studies.map((one) =>
              item(
                k.stack([
                  k.t(
                    [{ text: one.place ?? one.title, weight: 700 }],
                    {},
                    { end: one.place ? one.marks : one.dates, role: 'sub' },
                  ),
                  one.place
                    ? k.t([{ text: one.title, isItalic: true }], {}, { end: one.dates })
                    : null,
                ]),
              ),
            ),
            'education',
          ),
          part(skin, f, 'jobs'),
          part(skin, f, 'projects'),
          part(skin, f, 'responsibilities', 'Leadership and activities'),
          others(skin, f, [
            'summary',
            'jobs',
            'projects',
            'studies',
            'responsibilities',
            'skills',
            'languages',
            'certificates',
          ]),
          section(
            skin,
            'Skills and other facts',
            more.length > 0 ? [item(k.stack([...more], { gap: 1.5 }))] : [],
            'skills',
          ),
          part(skin, f, 'summary', 'Profile'),
        ],
        { gap: 9 },
      ),
    ],
  };
}

/** A side in full colour with everything short; the work beside it. */
export function sidebar(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.4, scale);
  const side = 186 as const;
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 13.2, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 5,
    item: 10,
    line: 2.5,
    job: (job) => titleFirst(skin, job, 10.8),
  };
  const block = (title: string, lines: Node[], name: string, gap = 2.5) =>
    lines.length > 0
      ? k.stack(
          [
            k.stack([k.t(title, { size: 10.4, weight: 700, ink: 'white' }, { role: 'heading' })], {
              pad: [0, 0, 3, 0],
              line: { bottom: edge(0.5, 'pale') },
            }),
            k.stack(lines, { gap }),
          ],
          { gap: 6, part: name },
        )
      : null;
  const on = (text: string, weight: 400 | 600 = 400) =>
    k.t(text, { size: 9.2, ink: 'white', weight });
  return {
    name: f.name,
    pad: [k.spaced(38), 0, k.spaced(36), 0],
    base: k.base,
    side: { at: 'left', w: side, fill: 'accent' },
    sheets: [
      k.stack([
        k.cols([
          [
            side,
            k.stack(
              [
                k.stack(
                  [
                    k.t(
                      f.name,
                      {
                        size: f.name.length > 22 ? 19.5 : 25,
                        weight: 700,
                        ink: 'white',
                        leading: 1.1,
                      },
                      { role: 'title', spot: 'name' },
                    ),
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 10.8, ink: 'pale' },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : null,
                  ],
                  { gap: 6, part: 'contact' },
                ),
                block(
                  'Contact',
                  f.contact.map((one) =>
                    k.t(
                      [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                      { size: 9.2, ink: 'white' },
                      { spot: 'contact' },
                    ),
                  ),
                  'contact',
                ),
                block(
                  'Skills',
                  f.skills.map((name) => on(name)),
                  'skills',
                ),
                block(
                  'Education',
                  f.studies.map((one) =>
                    k.stack([
                      on(one.title, 600),
                      one.place ? on(one.place) : null,
                      where(one.marks, one.dates)
                        ? k.t(where(one.marks, one.dates), { size: 9.2, ink: 'pale' })
                        : null,
                    ]),
                  ),
                  'education',
                  7,
                ),
                block(
                  'Languages',
                  f.languages.map((name) => on(name)),
                  'extras',
                ),
                block(
                  'Certificates',
                  f.certificates.map((name) => on(name)),
                  'extras',
                  4,
                ),
              ],
              { gap: 20, pad: [0, 18, 0, 26] },
            ),
          ],
          [
            'fill',
            k.stack(
              [
                f.summary.length > 0
                  ? k.stack(
                      f.summary.map((text) => k.t(text, { size: 11.2, leading: 1.5, ink: 'soft' })),
                      {
                        gap: 4,
                        part: 'summary',
                        kind: 'summary',
                      },
                    )
                  : null,
                part(skin, f, 'jobs'),
                others(skin, f, [
                  'summary',
                  'jobs',
                  'studies',
                  'skills',
                  'languages',
                  'certificates',
                ]),
              ],
              { gap: 18, pad: [0, 36, 0, 28] },
            ),
          ],
        ]),
      ]),
    ],
  };
}

const yearOf = (months: number | null) =>
  months === null ? null : String(Math.floor(months / 12));

/** Work and study on one line down the page, newest first, each year standing in the margin. */
export function timeline(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.4, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.t(title, { size: 9.2, weight: 700, isCaps: true, ink: 'accent' }, { role: 'heading' }),
    head: 4,
    item: 6,
    line: 2,
    job: (job) => titleFirst(skin, job),
  };
  interface Stop {
    at: number;
    year: string;
    node: Item;
    kind: string;
    part: string;
  }
  const label = (text: string) => k.t(text, { size: 8, weight: 700, isCaps: true, ink: 'accent' });
  const jobStop = (job: FactJob): Stop => ({
    at: job.start ?? 0,
    year: yearOf(job.start) ?? '',
    kind: 'experience',
    part: 'experience',
    node: item(
      k.stack([
        label(job.isCurrent ? 'Work, now' : 'Work'),
        k.t(
          [{ text: job.title, weight: 700, size: k.sized(11.6), spot: 'job' }],
          {},
          { end: job.dates ? [{ text: job.dates, ink: 'mute' }] : null, role: 'sub' },
        ),
        where(job.company, job.location)
          ? k.t(where(job.company, job.location), { ink: 'soft' })
          : null,
      ]),
      bullets(skin, job.points),
    ),
  });
  const studyStop = (one: FactStudy): Stop => ({
    at: one.start ?? one.end ?? 0,
    year: yearOf(one.start ?? one.end) ?? '',
    kind: 'education',
    part: 'education',
    node: item(
      k.stack([
        label('Study'),
        k.t(
          [{ text: one.title, weight: 700, size: k.sized(11.6) }],
          {},
          { end: one.dates ? [{ text: one.dates, ink: 'mute' }] : null, role: 'sub' },
        ),
        where(one.place, one.marks) ? k.t(where(one.place, one.marks), { ink: 'soft' }) : null,
      ]),
    ),
  });
  const stops = [...f.jobs.map(jobStop), ...f.studies.map(studyStop)].sort((a, b) => b.at - a.at);
  const short = [
    part(skin, f, 'skills'),
    part(skin, f, 'certificates'),
    part(skin, f, 'languages'),
  ].filter((node) => node !== null);
  return {
    name: f.name,
    pad: [k.spaced(42), 44, k.spaced(36), 40],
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
                          { size: 12, ink: 'accent', weight: 600 },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : null,
                  ],
                  { gap: 3, part: 'contact' },
                ),
              ],
              [
                190,
                k.stack(
                  f.contact.map((one) =>
                    k.t(
                      [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                      { size: 9.2, align: 'right', ink: 'soft' },
                      { spot: 'contact' },
                    ),
                  ),
                  { gap: 1, part: 'contact' },
                ),
              ],
            ],
            { gap: 20 },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text, { size: 10.4, leading: 1.45 })),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          k.stack(
            stops.map((stop, index) =>
              k.cols(
                [
                  [
                    56,
                    k.t(stops[index - 1]?.year === stop.year ? ' ' : stop.year || ' ', {
                      size: 16,
                      weight: 700,
                      ink: 'accent',
                      align: 'right',
                      leading: 1.15,
                    }),
                  ],
                  [
                    'fill',
                    k.stack(
                      [
                        k.stack([stop.node.first, stop.node.rest[0]], { gap: 2, isWhole: true }),
                        stop.node.rest.slice(1),
                      ],
                      {
                        gap: 2,
                        pad: [0, 0, index === stops.length - 1 ? 0 : 16, 20],
                        line: { left: edge(1.5, 'accent') },
                        hasDot: true,
                        kind: stop.kind,
                        part: stop.part,
                      },
                    ),
                  ],
                ],
                { gap: 14, align: 'stretch' },
              ),
            ),
          ),
          others(skin, f, ['summary', 'jobs', 'studies', 'skills', 'certificates', 'languages']),
          short.length > 0
            ? k.cols(
                short.map((node) => ['fill', node]),
                { gap: 22 },
              )
            : null,
        ],
        { gap: 16 },
      ),
    ],
  };
}

/** What they are good at in a panel on top, results beside skills; then every job with its dates. */
export function combination(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.4, scale);
  const best = strongest(f.jobs, 4);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.stack([k.t(title, { size: 12, weight: 700, ink: 'accent' }, { role: 'heading' })], {
        pad: [0, 0, 0, 8],
        line: { left: edge(4, 'accent') },
      }),
    head: 6,
    item: 9,
    line: 2,
    job: (job) => titleFirst(skin, job, 10.4),
  };
  const jobs = best.length > 1 ? without(f.jobs, best) : f.jobs;
  const sub = (text: string) =>
    k.t(text, { size: 10.8, weight: 700, ink: 'accent' }, { role: 'heading' });
  return {
    name: f.name,
    pad: [k.spaced(40), 42, k.spaced(36), 42],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: 25, weight: 700, leading: 1.15 },
                { role: 'title', spot: 'name' },
              ),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 12, weight: 600, ink: 'accent' },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
              f.contact.length > 0
                ? k.t(
                    contactRuns(f.contact, '  |  '),
                    { size: 9.2, ink: 'soft' },
                    { spot: 'contact' },
                  )
                : null,
            ],
            { gap: 2, part: 'contact' },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text, { size: 10.4 })),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          best.length > 1
            ? k.stack(
                [
                  k.cols(
                    [
                      [
                        'fill',
                        k.stack(
                          [
                            sub('Key results'),
                            ...best.map((line) =>
                              k.stack([
                                k.t([lineRun(line.text)], { weight: 600 }),
                                k.t(line.from, { size: 8.8, ink: 'mute' }),
                              ]),
                            ),
                          ],
                          { gap: 6, kind: 'results', part: 'experience' },
                        ),
                      ],
                      f.skills.length > 0
                        ? [
                            160,
                            k.stack(
                              [
                                sub('Skills'),
                                k.stack(
                                  f.skills.map((name) => k.t(name)),
                                  { gap: 2 },
                                ),
                              ],
                              {
                                gap: 6,
                                part: 'skills',
                                kind: 'skills',
                                pad: [0, 0, 0, 14],
                                line: { left: edge(0.75, 'rule') },
                              },
                            ),
                          ]
                        : null,
                    ],
                    { gap: 18, align: 'stretch' },
                  ),
                ],
                { fill: 'wash', pad: [14, 16, 14, 16], isWhole: true },
              )
            : part(skin, f, 'skills'),
          section(skin, 'Work history', jobs.map(skin.job), 'experience'),
          others(skin, f, ['summary', 'jobs', 'skills']),
        ],
        { gap: 15 },
      ),
    ],
  };
}

/** One job, answered point by point: what it asks for on the left, where they did it on the right. */
export function targeted(f: Facts, scale: number): Layout {
  const k = kitOf('serif', 10, 1.4, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 13.2, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 5,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job, 10.8),
  };
  const asks = f.aim ? f.aim.asks : f.skills;
  const proven = proofOf(f.jobs, asks, { most: 7, each: 2 }, speaksOf);
  const isTable = proven.length > 1;
  // What is asked for, is on their list, and no line shows: named, and not dressed up.
  const alsoHave = f.aim
    ? asks.filter((name) => isListed(name, f.skills) && !proven.some((one) => one.skill === name))
    : [];
  const jobs = isTable
    ? without(
        f.jobs,
        proven.flatMap((one) => one.lines),
      )
    : f.jobs;
  const cell = (text: string) => k.t(text, { weight: 700, ink: 'white', size: 9.6 });
  return {
    name: f.name,
    pad: [k.spaced(42), 48, k.spaced(38), 48],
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
                      { size: 23, weight: 700, leading: 1.15 },
                      { role: 'title', spot: 'name' },
                    ),
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 11.2, ink: 'soft' },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : null,
                    f.contact.length > 0
                      ? k.t(
                          contactRuns(f.contact, '  ·  '),
                          { size: 9.2, ink: 'soft' },
                          { spot: 'contact' },
                        )
                      : null,
                  ],
                  { gap: 2, part: 'contact' },
                ),
              ],
              f.aim
                ? [
                    170,
                    k.stack(
                      [
                        k.t('For the role of', { size: 8.8, ink: 'mute' }),
                        k.t(f.aim.title, { size: 11.2, weight: 700, ink: 'accent', leading: 1.25 }),
                        k.t(f.aim.company, { size: 9.6 }),
                      ],
                      { pad: [0, 0, 0, 12], line: { left: edge(2, 'accent') } },
                    ),
                  ]
                : null,
            ],
            { gap: 18, align: 'middle' },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text)),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          isTable
            ? k.table({
                widths: [136, 'fill'],
                head: [cell(f.aim ? 'You ask for' : 'What I bring'), cell('Where I have done it')],
                headFill: 'accent',
                sideFill: 'wash',
                grid: 'box',
                pad: [6, 9],
                part: 'experience',
                kind: 'proof',
                rows: [
                  ...proven.map(({ skill, lines }) => [
                    k.t(skill, { weight: 700, size: 10.4 }),
                    k.stack(
                      lines.map((line) =>
                        k.t([
                          lineRun(line.text),
                          {
                            text: `  ${line.from}`,
                            ink: 'mute',
                            isItalic: false,
                            size: k.sized(8.8),
                          },
                        ]),
                      ),
                      { gap: 3 },
                    ),
                  ]),
                  ...(alsoHave.length > 0
                    ? [
                        [
                          k.t('Also on my list', { weight: 700, size: 10.4 }),
                          k.t(alsoHave.join(', ')),
                        ],
                      ]
                    : []),
                ],
              })
            : null,
          section(skin, 'Experience', jobs.map(skin.job), 'experience'),
          others(skin, f, ['summary', 'jobs']),
        ],
        { gap: 15 },
      ),
    ],
  };
}
