import {
  across,
  bullets,
  comma,
  contactRuns,
  employerFirst,
  item,
  lineRun,
  others,
  part,
  projectItem,
  section,
  spokenLine,
  titleFirst,
  where,
  type Skin,
} from '../blocks';
import { linesOf, proofOf, without, type Facts } from '../facts';
import { edge, kitOf } from '../kit';
import type { Layout, Node, StackNode } from '../types';
import { speaksOf } from '../../review/skills';

/** For changing field, coming back, leaving the forces, and starting out. */

/** Four things they do well, each with its proof; the jobs follow as a short table. */
export function skills(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.4, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.stack([k.t(title, { size: 11.6, weight: 700 }, { role: 'heading' })], {
        pad: [0, 0, 3, 0],
        line: { bottom: edge(1.5, 'accent') },
      }),
    head: 6,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job),
  };
  const proven = proofOf(f.jobs, f.skills, { most: 4, each: 3 }, speaksOf);
  const isProven = proven.length > 1;
  const jobs = isProven
    ? without(
        f.jobs,
        proven.flatMap((one) => one.lines),
      )
    : f.jobs;
  const left = linesOf(jobs);
  const card = ({ skill, lines }: (typeof proven)[number]): Node =>
    k.stack(
      [
        k.t(skill, { size: 15, weight: 700, ink: 'accent', leading: 1.2 }, { role: 'sub' }),
        ...lines.map((line) =>
          k.stack([k.t([lineRun(line.text)]), k.t(line.from, { size: 8.8, ink: 'mute' })]),
        ),
      ],
      { gap: 5, pad: [8, 0, 0, 0], line: { top: edge(3, 'accent') } },
    );
  // No line names a skill: the skills stand large on their own, and claim nothing more.
  const largeSkills = k.stack(
    Array.from({ length: Math.ceil(f.skills.length / 2) }, (_, row) =>
      k.cols(
        [f.skills[row * 2], f.skills[row * 2 + 1]].map((name) => [
          'fill',
          k.stack([k.t(name ?? ' ', { size: 15, weight: 700, ink: 'accent', leading: 1.2 })], {
            pad: [6, 0, 6, 0],
            ...(name ? { line: { top: edge(1.5, 'accent') } } : {}),
          }),
        ]),
        { gap: 24, isWhole: true },
      ),
    ),
  );
  const doneThere =
    left.length > 0
      ? section(
          { ...skin, item: 3 },
          isProven ? 'More of what I did' : 'What I have done',
          left.map((line) =>
            item(
              k.t(
                [lineRun(line.text), { text: ` (${line.from})`, ink: 'mute', size: k.sized(8.8) }],
                {},
                { mark: '•' },
              ),
            ),
          ),
          'experience',
        )
      : null;
  const also = f.skills.filter((name) => !proven.some((one) => one.skill === name));
  const pairs: Node[] = [];
  for (let at = 0; at < proven.length; at += 2) {
    const [one, two] = [proven[at], proven[at + 1]];
    if (one)
      pairs.push(
        k.cols(
          [
            ['fill', card(one)],
            ['fill', two ? card(two) : k.stack([])],
          ],
          { gap: 24, isWhole: true },
        ),
      );
  }
  return {
    name: f.name,
    pad: [k.spaced(42), 44, k.spaced(38), 44],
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
          f.special.next ? k.t(f.special.next, { size: 11.2, leading: 1.45, weight: 600 }) : null,
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text, { size: 10.4, leading: 1.45 })),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          isProven
            ? k.stack(
                [
                  ...pairs,
                  also.length > 0
                    ? k.t([{ text: 'Also: ', weight: 700 }, { text: also.join(', ') }])
                    : null,
                ],
                { gap: 16, part: 'skills', kind: 'proof' },
              )
            : f.skills.length > 0
              ? k.stack([largeSkills], { part: 'skills', kind: 'skills' })
              : null,
          isProven ? null : doneThere,
          jobs.length > 0
            ? section(
                skin,
                'Where I have worked',
                [
                  item(
                    k.table({
                      widths: [112, 'fill', 170],
                      grid: 'rows',
                      pad: [4, 0],
                      rows: jobs.map((job) => [
                        k.t(job.dates ?? '', { ink: 'mute' }),
                        k.t([{ text: job.title, weight: 600, spot: 'job' }]),
                        k.t(comma(job.company, job.location)),
                      ]),
                    }),
                  ),
                ],
                'experience',
              )
            : null,
          isProven ? doneThere : null,
          others(skin, f, ['summary', 'jobs', 'skills']),
        ],
        { gap: 15 },
      ),
    ],
  };
}

/** Says at once that they are back, shows the break as a line like any other, dates on the left. */
export function returner(f: Facts, scale: number): Layout {
  const k = kitOf('serif', 10, 1.4, scale);
  const gutter = 96 as const;
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 14, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 6,
    item: 10,
    line: 2,
    job: (job) =>
      item(
        k.cols(
          [
            [gutter, k.t(job.dates ?? '', { ink: 'mute' })],
            [
              'fill',
              k.stack(
                [
                  k.t(
                    [{ text: job.title, weight: 700, size: k.sized(10.8), spot: 'job' }],
                    {},
                    { role: 'sub' },
                  ),
                  comma(job.company, job.location)
                    ? k.t(comma(job.company, job.location), { ink: 'soft' })
                    : null,
                  ...bullets(skin, job.points),
                ],
                { gap: 2 },
              ),
            ],
          ],
          { gap: 14 },
        ),
      ),
  };
  const { pause, next } = f.special;
  const hasPause = Boolean(pause.dates.trim() || pause.reason.trim());
  // Above the job that ended when the break began. Without a year it stands on top.
  const year = Number(/(?:19|20)\d\d/.exec(pause.dates)?.[0] ?? 0);
  const before = f.jobs.findIndex((job) => job.end !== null && job.end <= year * 12 + 11);
  const above = year === 0 ? 0 : before === -1 ? f.jobs.length : before;
  const fresh = [...f.certificates, ...pause.points.filter((line) => line.trim())];
  return {
    name: f.name,
    pad: [k.spaced(44), 48, k.spaced(40), 48],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(f.name, { size: 27, weight: 700, leading: 1.1 }, { role: 'title', spot: 'name' }),
              f.headline
                ? k.t(f.headline, { size: 12, ink: 'soft' }, { role: 'subtitle', spot: 'headline' })
                : null,
              f.contact.length > 0
                ? k.t(
                    contactRuns(f.contact, '  ·  '),
                    { size: 9.6, ink: 'soft' },
                    { spot: 'contact' },
                  )
                : null,
            ],
            { gap: 3, part: 'contact' },
          ),
          next || f.summary.length > 0 || fresh.length > 0
            ? k.stack(
                [
                  k.t(
                    'Ready to start again',
                    { size: 14, weight: 700, ink: 'white' },
                    { role: 'heading' },
                  ),
                  next ? k.t(next, { size: 11.2, ink: 'white', leading: 1.45 }) : null,
                  ...f.summary.map((text) =>
                    k.t(text, { ink: 'white', size: next ? 9.6 : 11.2, leading: 1.45 }),
                  ),
                  fresh.length > 0
                    ? k.t(
                        [{ text: 'Kept up to date: ', weight: 700 }, { text: fresh.join('; ') }],
                        {
                          ink: 'white',
                        },
                      )
                    : null,
                ],
                {
                  gap: 5,
                  fill: 'accent',
                  pad: [14, 18, 14, 18],
                  isWhole: true,
                  part: 'summary',
                  kind: 'summary',
                },
              )
            : null,
          section(
            skin,
            'Work',
            [
              ...f.jobs.slice(0, above).map(skin.job),
              ...(hasPause
                ? [
                    item(
                      k.stack(
                        [
                          k.cols(
                            [
                              [gutter, k.t(pause.dates, { weight: 600 })],
                              [
                                'fill',
                                k.stack([
                                  k.t('Career break', { weight: 700, size: 10.8 }, { role: 'sub' }),
                                  pause.reason.trim() ? k.t(pause.reason) : null,
                                ]),
                              ],
                            ],
                            { gap: 14 },
                          ),
                        ],
                        { fill: 'wash', pad: [8, 10, 8, 0] },
                      ),
                    ),
                  ]
                : []),
              ...f.jobs.slice(above).map(skin.job),
            ],
            'experience',
          ),
          others(skin, f, ['summary', 'jobs', 'certificates']),
        ],
        { gap: 16 },
      ),
    ],
  };
}

/** What each appointment was in the service, beside what it means in a company. */
export function defence(f: Facts, scale: number): Layout {
  const k = kitOf('office', 10.8, 1.3, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.stack(
        [
          k.t(
            title,
            { size: 11.2, weight: 700, ink: 'white', isCaps: true, leading: 1 },
            { role: 'heading' },
          ),
        ],
        {
          fill: 'ink',
          pad: [4, 8, 4, 8],
        },
      ),
    head: 6,
    item: 8,
    line: 2,
    job: (job) => employerFirst(skin, job),
  };
  const { service, next } = f.special;
  const head = (text: string) => k.t(text, { weight: 700, size: 10.8 });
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
                      { size: 25, weight: 700, isCaps: true, leading: 1.1 },
                      { role: 'title', spot: 'name' },
                    ),
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 12.6, ink: 'accent', weight: 700 },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : null,
                  ],
                  { gap: 2, part: 'contact' },
                ),
              ],
              [
                190,
                k.stack(
                  f.contact.map((one) =>
                    k.t(
                      [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                      { size: 10, align: 'right' },
                      { spot: 'contact' },
                    ),
                  ),
                  { part: 'contact' },
                ),
              ],
            ],
            { gap: 16, align: 'bottom' },
          ),
          next || f.summary.length > 0
            ? k.stack(
                [next ? k.t(next, { weight: 700 }) : null, ...f.summary.map((text) => k.t(text))],
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          service.length > 0
            ? section(
                skin,
                'What my service means in a company',
                [
                  item(
                    k.table({
                      widths: [200, 'fill'],
                      head: [head('In the service'), head('In a company')],
                      headFill: 'wash',
                      grid: 'box',
                      pad: [5, 8],
                      rows: service.map((row) => [k.t(row.was, { weight: 700 }), k.t(row.means)]),
                    }),
                  ),
                ],
                'extras',
                'text',
              )
            : null,
          f.skills.length > 0
            ? section(skin, 'What I can run for you', [item(across(k, f.skills, 3))], 'skills')
            : null,
          section(skin, 'Appointments', f.jobs.map(skin.job), 'experience'),
          part(skin, f, 'achievements', 'Awards and commendations'),
          part(skin, f, 'studies', 'Education and courses'),
          others(skin, f, ['summary', 'jobs', 'skills', 'achievements', 'studies']),
        ],
        { gap: 12 },
      ),
    ],
  };
}

/** Large and open: what was studied and what was built stand side by side, before any job. */
export function starter(f: Facts, scale: number): Layout {
  const k = kitOf('round', 10, 1.45, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 15, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 6,
    item: 10,
    line: 3,
    job: (job) => titleFirst(skin, job, 11.2),
  };
  const studies = section(
    skin,
    'What I studied',
    f.studies.map((one) =>
      item(
        k.stack(
          [
            k.t(one.title, { weight: 700, size: 11.2 }, { role: 'sub' }),
            one.place ? k.t(one.place) : null,
            where(one.dates, null) ? k.t(where(one.dates, null), { ink: 'mute' }) : null,
            one.marks ? k.t(one.marks, { size: 15, weight: 700, ink: 'accent' }) : null,
          ],
          { gap: 1 },
        ),
      ),
    ),
    'education',
  );
  const left = [
    studies,
    part(skin, f, 'skills', 'What I can do'),
    part(skin, f, 'languages', 'Languages'),
    part(skin, f, 'certificates', 'Courses'),
  ].filter((node): node is StackNode => node !== null);
  const projects = section(
    skin,
    'What I have made',
    f.projects.map((one) => projectItem(skin, one)),
    'projects',
    'text',
  );
  const jobs = section(
    skin,
    f.projects.length > 0 ? 'Work so far' : 'What I have done',
    f.jobs.map(skin.job),
    'experience',
  );
  const right = [
    projects,
    jobs,
    ...others(skin, f, [
      'summary',
      'jobs',
      'projects',
      'studies',
      'skills',
      'languages',
      'certificates',
    ]),
  ].filter((node): node is StackNode => node !== null);
  return {
    name: f.name,
    pad: [0, 40, k.spaced(36), 40],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: f.name.length > 24 ? 25 : 33, weight: 700, ink: 'accent', leading: 1.05 },
                { role: 'title', spot: 'name' },
              ),
              f.headline
                ? k.t(f.headline, { size: 13.2 }, { role: 'subtitle', spot: 'headline' })
                : null,
              f.contact.length > 0
                ? k.t(contactRuns(f.contact, '   '), { ink: 'soft' }, { spot: 'contact' })
                : null,
            ],
            { gap: 5, isBleed: true, fill: 'wash', pad: [34, 40, 22, 40], part: 'contact' },
          ),
          f.special.next || f.summary.length > 0
            ? k.stack(
                [
                  f.special.next ? k.t(f.special.next, { size: 12, leading: 1.45 }) : null,
                  ...f.summary.map((text) => k.t(text, { size: 11.2, leading: 1.5 })),
                ],
                { gap: 4, part: 'summary', kind: 'summary' },
              )
            : null,
          left.length > 0 && right.length > 0
            ? k.cols(
                [
                  [200, k.stack(left, { gap: 20 })],
                  ['fill', k.stack(right, { gap: 20 })],
                ],
                { gap: 28 },
              )
            : k.stack([...left, ...right], { gap: 20 }),
        ],
        { gap: 20 },
      ),
    ],
  };
}

/** The exam table of a placement cell. School years come from what was typed. */
const examRows = (f: Facts) => [
  ...f.studies.map((one) => ({
    exam: one.title,
    place: one.place ?? '',
    year: one.end === null ? (one.dates ?? '') : String(Math.floor(one.end / 12)),
    marks: one.marks ?? '',
  })),
  ...f.special.schooling.map((row) => ({
    exam: row.exam,
    place: row.board,
    year: row.year,
    marks: row.marks,
  })),
];

/** The placement cell's page: name beside institute, marks in a table, grey bands, tight lines. */
export function campus(f: Facts, scale: number): Layout {
  const k = kitOf('office', 10.4, 1.25, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.stack(
        [k.t(title, { size: 10.8, weight: 700, isCaps: true, leading: 1 }, { role: 'heading' })],
        {
          fill: 'track',
          pad: [3, 6, 3, 6],
        },
      ),
    head: 4,
    item: 5,
    line: 1,
    job: (job) => {
      const { first, rest } = titleFirst(skin, { ...job, location: null });
      return { first, rest };
    },
  };
  const rows = examRows(f);
  const hasMarks = rows.some((row) => row.marks);
  const [study] = f.studies;
  const head = (text: string, align: 'left' | 'centre' = 'left') =>
    k.t(text, { weight: 700, align });
  return {
    name: f.name,
    pad: [k.spaced(32), 36, k.spaced(30), 36],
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
                      { size: 19.5, weight: 700, leading: 1.15 },
                      { role: 'title', spot: 'name' },
                    ),
                    study
                      ? k.t(study.title, { size: 10.8 })
                      : f.headline
                        ? k.t(f.headline, {}, { spot: 'headline' })
                        : null,
                    study?.place ? k.t(study.place, { size: 10.8, weight: 700 }) : null,
                  ],
                  { part: 'contact' },
                ),
              ],
              [
                200,
                k.stack(
                  f.contact.map((one) =>
                    k.t(
                      [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                      { align: 'right' },
                      { spot: 'contact' },
                    ),
                  ),
                  { part: 'contact' },
                ),
              ],
            ],
            { gap: 14, align: 'middle' },
          ),
          rows.length > 0
            ? k.table({
                widths: hasMarks ? ['fill', 200, 56, 90] : ['fill', 240, 90],
                head: [
                  head('Examination'),
                  head('University or board'),
                  head('Year', 'centre'),
                  ...(hasMarks ? [head('Marks', 'centre')] : []),
                ],
                headFill: 'track',
                grid: 'box',
                pad: [3, 6],
                part: 'education',
                kind: 'education',
                rows: rows.map((row) => [
                  k.t(row.exam),
                  k.t(row.place),
                  k.t(row.year, { align: 'centre' }),
                  ...(hasMarks ? [k.t(row.marks, { align: 'centre', weight: 700 })] : []),
                ]),
              })
            : null,
          part(skin, f, 'achievements', 'Scholastic achievements'),
          section(skin, 'Internships and work', f.jobs.map(skin.job), 'experience'),
          part(skin, f, 'projects'),
          part(skin, f, 'responsibilities'),
          part(skin, f, 'skills', 'Technical skills'),
          others(skin, f, [
            'summary',
            'jobs',
            'projects',
            'studies',
            'skills',
            'achievements',
            'responsibilities',
          ]),
          part(skin, f, 'summary', 'About'),
        ],
        { gap: 8 },
      ),
    ],
  };
}

/** One ruled sheet: what kind of thing on the left, the line in the middle, the year on the right. */
export function bschool(f: Facts, scale: number): Layout {
  const k = kitOf('office', 10, 1.22, scale);
  const band = (title: string) =>
    k.stack(
      [
        k.t(
          title,
          { size: 10.4, weight: 700, ink: 'white', align: 'centre', isCaps: true, leading: 1 },
          { role: 'heading' },
        ),
      ],
      {
        fill: 'accent',
        pad: [3, 6, 3, 6],
      },
    );
  const skin: Skin = {
    k,
    heading: band,
    head: 0,
    item: 0,
    line: 1,
    job: (job) => titleFirst(skin, job),
  };
  const label = (text: string, below: string | null = null) =>
    k.stack([k.t(text, { weight: 700 }), below ? k.t(below, { size: 9.2, ink: 'soft' }) : null]);
  const lines = (list: string[]) => k.stack(bullets(skin, list), { gap: 1.5 });
  const grid = (
    title: string,
    rows: Parameters<typeof k.table>[0]['rows'],
    name: string,
    kind = name,
  ) =>
    rows.length > 0
      ? k.stack(
          [
            k.stack([band(title)], {}),
            k.table({
              widths: rows[0]?.length === 3 ? [112, 'fill', 72] : [112, 'fill'],
              grid: 'box',
              sideFill: 'tint',
              pad: [3.5, 6],
              rows,
            }),
          ],
          { part: name, kind },
        )
      : null;
  const exams = examRows(f);
  const hasMarks = exams.some((row) => row.marks);
  const extra: [string, string[]][] = [
    ['Leadership', f.special.responsibilities],
    ['Achievements', f.achievements],
    ['Certificates', f.certificates],
    ['Publications', f.special.publications],
    ['Teaching', f.special.teaching],
    ['Clients', f.special.clients],
    ['Languages', f.languages],
  ];
  return {
    name: f.name,
    pad: [k.spaced(32), 34, k.spaced(30), 34],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: 18, weight: 700, leading: 1.15, isCaps: true },
                { role: 'title', spot: 'name', end: f.contact.length > 0 ? null : f.headline },
              ),
              f.headline && f.contact.length > 0
                ? k.t(
                    f.headline,
                    { size: 10.8, ink: 'soft' },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
              f.contact.length > 0
                ? k.t(contactRuns(f.contact, '  |  '), { size: 9.6 }, { spot: 'contact' })
                : null,
            ],
            { part: 'contact' },
          ),
          k.stack(
            [
              exams.length > 0
                ? k.stack(
                    [
                      band('Academic record'),
                      k.table({
                        widths: hasMarks ? [152, 'fill', 72, 90] : ['fill', 240, 72],
                        grid: 'box',
                        pad: [3, 6],
                        rows: exams.map((row) => [
                          k.t(row.exam, { weight: 700 }),
                          k.t(row.place),
                          ...(hasMarks ? [k.t(row.marks, { align: 'centre' })] : []),
                          k.t(row.year, { align: 'centre' }),
                        ]),
                      }),
                    ],
                    { part: 'education', kind: 'education' },
                  )
                : null,
              grid(
                'Work experience',
                f.jobs.map((job) => [
                  k.stack([
                    k.t(job.company ?? job.title, { weight: 700 }),
                    job.location ? k.t(job.location, { size: 9.2, ink: 'soft' }) : null,
                  ]),
                  k.stack(
                    [
                      k.t([{ text: job.title, weight: 700, spot: 'job' }], {}, { role: 'sub' }),
                      ...bullets(skin, job.points),
                    ],
                    { gap: 1.5 },
                  ),
                  k.t(job.dates ?? '', { size: 9.2, align: 'centre' }),
                ]),
                'experience',
              ),
              grid(
                'Projects',
                f.projects.map((one) => [
                  k.stack([
                    label(one.title),
                    one.link
                      ? k.t([{ text: one.link.text, href: one.link.href }], {
                          size: 8.8,
                          ink: 'soft',
                        })
                      : null,
                  ]),
                  lines(one.points),
                  k.t(one.dates ?? '', { size: 9.2, align: 'centre' }),
                ]),
                'projects',
                'text',
              ),
              grid(
                'Leadership and achievements',
                [
                  ...extra
                    .filter(([, list]) => list.length > 0)
                    .map(([title, list]) => [
                      label(title),
                      title === 'Languages' ? k.t(spokenLine(list)) : lines(list),
                    ]),
                  ...(f.special.licences.length > 0
                    ? [
                        [
                          label('Licences'),
                          lines(f.special.licences.map((one) => comma(one.name, one.issuer))),
                        ],
                      ]
                    : []),
                ],
                'extras',
                'text',
              ),
              grid(
                'Skills and profile',
                [
                  ...(f.skills.length > 0 ? [[label('Skills'), k.t(f.skills.join(', '))]] : []),
                  ...(f.summary.length > 0
                    ? [[label('Profile'), k.stack(f.summary.map((text) => k.t(text)))]]
                    : []),
                ],
                'skills',
              ),
            ],
            { gap: 0 },
          ),
        ],
        { gap: 8 },
      ),
    ],
  };
}
