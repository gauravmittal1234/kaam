import {
  bullets,
  contactRuns,
  item,
  lineRun,
  others,
  section,
  titleFirst,
  type Skin,
} from '../blocks';
import { linesOf, strongest, without, type FactLine, type Facts } from '../facts';
import { edge, kitOf } from '../kit';
import type { Layout, Node, Run } from '../types';

/** For careers that can be shown: figures, targets, charts, cases, pieces of work, clients. */

/** The top third of the page is their three best figures, white on colour. */
export function metrics(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.42, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 13.2, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 6,
    item: 10,
    line: 2.5,
    job: (job) => titleFirst(skin, job, 10.8),
  };
  const found = strongest(f.jobs, 3, true);
  const best = found.length > 1 ? found : [];
  const jobs = without(f.jobs, best);
  return {
    name: f.name,
    pad: [0, 44, k.spaced(36), 44],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.stack(
                [
                  k.t(
                    f.name,
                    { size: 23, weight: 700, ink: 'white', leading: 1.15 },
                    { role: 'title', spot: 'name' },
                  ),
                  f.headline
                    ? k.t(
                        f.headline,
                        { size: 11.2, ink: 'pale' },
                        { role: 'subtitle', spot: 'headline' },
                      )
                    : null,
                  f.contact.length > 0
                    ? k.t(
                        contactRuns(f.contact, '   ').map((run) => ({
                          ...run,
                          ink: 'pale' as const,
                        })),
                        { size: 9.2, ink: 'pale' },
                        { spot: 'contact' },
                      )
                    : null,
                ],
                { gap: 2, part: 'contact' },
              ),
              best.length > 0
                ? k.stack(
                    [
                      k.cols(
                        best.map((line) => [
                          'fill',
                          k.stack(
                            [
                              k.t(line.figure ?? '', {
                                size: (line.figure ?? '').length > 8 ? 19.5 : 27,
                                weight: 700,
                                ink: 'white',
                                leading: 1.05,
                              }),
                              k.t([lineRun(line.text)], { size: 9.2, ink: 'white', leading: 1.4 }),
                              k.t(line.from, { size: 8.8, ink: 'pale' }),
                            ],
                            { gap: 5, pad: [8, 0, 0, 0], line: { top: edge(1.5, 'pale') } },
                          ),
                        ]),
                        { gap: 18, align: 'top' },
                      ),
                    ],
                    { part: 'experience', kind: 'results' },
                  )
                : null,
            ],
            { gap: 20, isBleed: true, fill: 'accent', pad: [34, 44, 26, 44] },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text, { size: 11.2, leading: 1.5 })),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          section(skin, 'Experience', jobs.map(skin.job), 'experience'),
          others(skin, f, ['summary', 'jobs']),
        ],
        { gap: 17 },
      ),
    ],
  };
}

const plainNumber = (text: string): number | null => {
  const found = /\d[\d,]*(?:\.\d+)?/.exec(text);
  return found ? Number(found[0].replaceAll(',', '')) : null;
};
const unitOf = (text: string) => text.replace(/[\d.,\s]/g, '').toLowerCase();
/** Achieved as a share of the target. Null unless both are in the same words. */
export function shareOf(goal: string, got: string): number | null {
  const [a, b] = [plainNumber(goal), plainNumber(got)];
  if (!a || b === null || unitOf(goal) !== unitOf(got)) return null;
  return b / a;
}

/** Targets against results, line by line, the way a sales head reads a team. */
export function scorecard(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.38, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 12.6, weight: 700 }, { role: 'heading' }),
    head: 6,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job),
  };
  const { targets } = f.special;
  const shares = targets.map((row) => shareOf(row.goal, row.got));
  const top = Math.max(1, ...shares.map((share) => share ?? 0));
  const hasNotes = targets.some((row) => row.note);
  const results = linesOf(f.jobs).filter((line) => line.figure !== null);
  const isTable = results.length > 1;
  const jobs = isTable ? without(f.jobs, results) : f.jobs;
  const head = (text: string, align: 'left' | 'right' = 'left') =>
    k.t(text, { size: 8.8, weight: 700, ink: 'mute', align });
  const right = (text: string, weight: 400 | 700 = 400) => k.t(text, { align: 'right', weight });
  return {
    name: f.name,
    pad: [k.spaced(40), 42, k.spaced(36), 42],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(f.name, { size: 25, weight: 700, leading: 1.1 }, { role: 'title', spot: 'name' }),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 12, weight: 600, ink: 'accent' },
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
            { gap: 2, part: 'contact', pad: [0, 0, 10, 0], line: { bottom: edge(3, 'accent') } },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text)),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          targets.length > 0
            ? section(
                skin,
                'Against target',
                [
                  item(
                    k.table({
                      widths: ['fill', 66, 66, 44, 120, ...(hasNotes ? ([120] as const) : [])],
                      head: [
                        head('Period'),
                        head('Target', 'right'),
                        head('Achieved', 'right'),
                        head('Share', 'right'),
                        head(' '),
                        ...(hasNotes ? [head('Note')] : []),
                      ],
                      grid: 'rows',
                      pad: [5, 5],
                      rows: targets.map((row, index) => {
                        const share = shares[index] ?? null;
                        return [
                          k.t(row.period, { weight: 600 }),
                          right(row.goal),
                          right(row.got, 700),
                          right(share === null ? '' : `${Math.round(share * 100)}%`, 700),
                          share === null
                            ? k.t(' ')
                            : k.stack(
                                [
                                  {
                                    t: 'bar' as const,
                                    from: 0,
                                    to: share / top,
                                    h: 8 as const,
                                    track: 1 / top,
                                    tone: share >= 1 ? ('accent' as const) : ('mute' as const),
                                  },
                                ],
                                { pad: [3, 0, 0, 0] },
                              ),
                          ...(hasNotes ? [k.t(row.note, { size: 8.8, ink: 'soft' })] : []),
                        ];
                      }),
                    }),
                  ),
                ],
                'extras',
                'text',
              )
            : null,
          isTable
            ? section(
                skin,
                'Results on record',
                [
                  item(
                    k.table({
                      widths: [128, 'fill', 104],
                      head: [head('Result'), head('How'), head('Where')],
                      grid: 'rows',
                      pad: [6, 4],
                      rows: results.map((line) => [
                        k.t(line.figure ?? '', {
                          size: (line.figure ?? '').length > 14 ? 11.6 : 14,
                          weight: 700,
                          ink: 'accent',
                          leading: 1.2,
                        }),
                        k.t([lineRun(line.text)]),
                        k.t(line.from, { ink: 'soft' }),
                      ]),
                    }),
                  ),
                ],
                'experience',
                'results',
              )
            : null,
          section(skin, 'Roles', jobs.map(skin.job), 'experience'),
          others(skin, f, ['summary', 'jobs']),
        ],
        { gap: 15 },
      ),
    ],
  };
}

/** The numbers either side of a "from X to Y", when both are of one kind. */
export function moveOf(
  line: FactLine,
): { before: string; after: string; a: number; b: number } | null {
  const parts = line.figure?.split(' to ') ?? [];
  if (parts.length !== 2) return null;
  const [before = '', after = ''] = parts;
  const [a, b] = [plainNumber(before), plainNumber(after)];
  if (a === null || b === null || Math.max(a, b) === 0) return null;
  // "12 to 5 minutes" says the unit once; "3 days to 4 hours" is two kinds, and no bar can hold it.
  if (unitOf(before) !== '' && unitOf(before) !== unitOf(after)) return null;
  const isPercent = after.includes('%');
  return { before: unitOf(before) === '' && isPercent ? `${before}%` : before, after, a, b };
}

/** A career drawn: years as bars on one scale, changes as before and after, figures large. */
export function charts(f: Facts, scale: number): Layout {
  const k = kitOf('round', 9.2, 1.4, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 14, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 6,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job, 10.4),
  };
  const spans = [
    ...f.jobs.map((job) => ({
      label: job.company ?? job.title,
      dates: job.dates,
      start: job.start,
      end: job.end,
      tone: 'accent' as const,
    })),
    ...f.studies.map((one) => ({
      label: one.place ?? one.title,
      dates: one.dates,
      start: one.start,
      end: one.end,
      tone: 'mute' as const,
    })),
  ].filter(
    (span): span is typeof span & { start: number; end: number } =>
      span.start !== null && span.end !== null && span.end >= span.start,
  );
  const from = Math.floor(Math.min(...spans.map((span) => span.start), f.now) / 12);
  const to = Math.ceil((Math.max(...spans.map((span) => span.end), 0) + 1) / 12);
  const place = (month: number) => (month / 12 - from) / Math.max(1, to - from);
  const every = Math.max(1, Math.ceil((to - from) / 6));
  const years = Array.from(
    { length: Math.ceil((to - from) / every) },
    (_, index) => from + index * every,
  );

  const all = linesOf(f.jobs);
  const moves = all
    .map((line) => ({ line, move: moveOf(line) }))
    .filter(
      (one): one is { line: FactLine; move: NonNullable<ReturnType<typeof moveOf>> } =>
        one.move !== null,
    )
    .slice(0, 3);
  const inMoves = new Set(moves.map(({ line }) => line));
  const tiles = strongest(f.jobs, 6, true)
    .filter((line) => ![...inMoves].some((one) => one.text === line.text))
    .slice(0, 3);
  const hasPictures = moves.length + tiles.length > 1;
  const barRow = (text: string, share: number, tone: 'accent' | 'mute') =>
    k.cols(
      [
        [
          'fill',
          {
            t: 'bar' as const,
            from: 0,
            to: Math.max(0.02, share),
            h: 14 as const,
            track: 0,
            tone,
          },
        ],
        [66, k.t(text, { weight: 700, size: 10.4, ink: tone === 'accent' ? 'accent' : 'mute' })],
      ],
      { gap: 6, align: 'middle' },
    );
  const cells = [
    ...moves.map(({ line, move }) =>
      k.stack(
        [
          barRow(move.before, move.a / Math.max(move.a, move.b), 'mute'),
          barRow(move.after, move.b / Math.max(move.a, move.b), 'accent'),
          k.t([lineRun(line.text)]),
          k.t(line.from, { size: 8.4, ink: 'mute' }),
        ],
        { gap: 3 },
      ),
    ),
    ...tiles.map((line) =>
      k.stack(
        [
          k.t(line.figure ?? '', {
            size: (line.figure ?? '').length > 12 ? 19.5 : 27,
            weight: 700,
            ink: 'accent',
            leading: 1.1,
          }),
          k.t([lineRun(line.text)]),
          k.t(line.from, { size: 8.4, ink: 'mute' }),
        ],
        { gap: 3 },
      ),
    ),
  ];
  const across = cells.length % 3 === 0 ? 3 : 2;
  const cellRows = Array.from({ length: Math.ceil(cells.length / across) }, (_, row) =>
    k.cols(
      Array.from({ length: across }, (__, col) => [
        'fill',
        cells[row * across + col] ?? k.stack([]),
      ]),
      { gap: 24 },
    ),
  );
  const jobs = hasPictures ? without(f.jobs, [...moves.map(({ line }) => line), ...tiles]) : f.jobs;
  return {
    name: f.name,
    pad: [k.spaced(36), 38, k.spaced(34), 38],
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
                      { size: f.name.length > 24 ? 23 : 30, weight: 700, leading: 1.05 },
                      { role: 'title', spot: 'name' },
                    ),
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 12, ink: 'accent', weight: 700 },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : null,
                  ],
                  { gap: 4, part: 'contact' },
                ),
              ],
              [
                180,
                k.stack(
                  f.contact.map((one) =>
                    k.t(
                      [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                      { align: 'right', ink: 'soft' },
                      { spot: 'contact' },
                    ),
                  ),
                  { part: 'contact' },
                ),
              ],
            ],
            { gap: 14 },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text, { size: 10.4, leading: 1.45 })),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          spans.length > 1
            ? k.stack(
                [
                  skin.heading('My years'),
                  k.stack(
                    [
                      ...spans.map((span) =>
                        k.cols(
                          [
                            [128, k.t(span.label, { weight: 700, size: 9.2 })],
                            [
                              'fill',
                              {
                                t: 'bar' as const,
                                from: place(span.start),
                                to: Math.min(1, place(span.end + 1)),
                                h: 11 as const,
                                track: 1,
                                tone: span.tone,
                              },
                            ],
                            [112, k.t(span.dates ?? '', { size: 8.8, ink: 'mute' })],
                          ],
                          { gap: 8, align: 'middle' },
                        ),
                      ),
                      k.cols(
                        [
                          [128, k.t(' ', { size: 8 })],
                          [
                            'fill',
                            k.cols(
                              years.map((year) => [
                                'fill',
                                k.t(String(year), { size: 8, ink: 'mute' }),
                              ]),
                            ),
                          ],
                          [112, k.t(' ', { size: 8 })],
                        ],
                        { gap: 8 },
                      ),
                    ],
                    { gap: 5 },
                  ),
                ],
                {
                  gap: 7,
                  isWhole: true,
                  fill: 'tint',
                  pad: [12, 14, 8, 14],
                  part: 'experience',
                  kind: 'chart',
                },
              )
            : null,
          hasPictures
            ? k.stack([skin.heading('What changed'), ...cellRows], {
                gap: 12,
                isWhole: true,
                part: 'experience',
                kind: 'results',
              })
            : null,
          section(skin, 'Work', jobs.map(skin.job), 'experience'),
          others(skin, f, ['summary', 'jobs']),
        ],
        { gap: 16 },
      ),
    ],
  };
}

/** Three or four pieces of work told whole: the problem, what they did, what came of it. */
export function stories(f: Facts, scale: number): Layout {
  const k = kitOf('serif', 10, 1.42, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 13.2, weight: 700 }, { role: 'heading' }),
    head: 6,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job),
  };
  const told = f.special.stories;
  const best = told.length > 0 ? [] : strongest(f.jobs, 4);
  const isTold = told.length > 0 || best.length > 1;
  const jobs = isTold ? without(f.jobs, best) : f.jobs;
  const label = (text: string) =>
    k.t(text, { size: 8.8, weight: 700, ink: 'accent', isCaps: true });
  const box = (title: string, text: string, isResult = false) =>
    k.stack([label(title), k.t(text, isResult ? { weight: 700 } : {})], { gap: 3 });
  const card = (number: number, title: Node, columns: Node[]) =>
    k.stack(
      [
        k.cols(
          [
            [36, k.t(String(number), { size: 27, weight: 700, ink: 'accent', leading: 1 })],
            ['fill', title],
          ],
          { gap: 6, align: 'middle' },
        ),
        k.cols(
          columns.map((node) => ['fill', node]),
          { gap: 16 },
        ),
      ],
      { gap: 7, pad: [9, 0, 0, 0], line: { top: edge(1, 'ink') }, isWhole: true },
    );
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
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text, { size: 10.8, leading: 1.45 })),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          isTold
            ? k.stack(
                [
                  k.t(
                    'Work worth telling',
                    { size: 16, weight: 700, ink: 'accent' },
                    { role: 'heading' },
                  ),
                  ...told.map((story, index) =>
                    card(
                      index + 1,
                      k.t(story.title, { size: 12.6, weight: 700, leading: 1.25 }, { role: 'sub' }),
                      [
                        story.problem.trim() ? box('The problem', story.problem) : null,
                        story.action.trim() ? box('What I did', story.action) : null,
                        story.result.trim() ? box('What came of it', story.result, true) : null,
                      ].filter((node) => node !== null),
                    ),
                  ),
                  ...best.map((line, index) =>
                    k.stack(
                      [
                        k.cols(
                          [
                            [
                              36,
                              k.t(String(index + 1), {
                                size: 27,
                                weight: 700,
                                ink: 'accent',
                                leading: 1,
                              }),
                            ],
                            [
                              'fill',
                              k.stack([
                                k.t([lineRun(line.text)], { size: 11.6, leading: 1.35 }),
                                k.t(line.from, { ink: 'mute' }),
                              ]),
                            ],
                            line.figure
                              ? [
                                  128,
                                  k.t(line.figure, {
                                    size: line.figure.length > 12 ? 13.2 : 18,
                                    weight: 700,
                                    ink: 'accent',
                                    align: 'right',
                                    leading: 1.15,
                                  }),
                                ]
                              : null,
                          ],
                          { gap: 10, align: 'middle' },
                        ),
                      ],
                      { pad: [10, 0, 0, 0], line: { top: edge(1, 'ink') }, isWhole: true },
                    ),
                  ),
                ],
                { gap: 14, part: 'experience', kind: 'proof' },
              )
            : null,
          section(skin, 'Where I have worked', jobs.map(skin.job), 'experience'),
          others(skin, f, ['summary', 'jobs']),
        ],
        { gap: 16 },
      ),
    ],
  };
}

/** A numbered register of pieces of work, with where, when and what each one led to. */
export function projects(f: Facts, scale: number): Layout {
  const k = kitOf('sans', 9.6, 1.4, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 12.6, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 6,
    item: 8,
    line: 2,
    job: (job) => titleFirst(skin, job),
  };
  const head = (text: string) => k.t(text, { size: 9.2, weight: 700, ink: 'white' });
  const number = (index: number) =>
    k.t(String(index + 1).padStart(2, '0'), { weight: 700, ink: 'accent', size: 12 });
  const own = f.projects;
  const work = linesOf(f.jobs);
  const rows = [
    ...own.map((one) => ({
      what: k.stack(
        [
          k.t(one.title, { weight: 700, size: 10.8 }, { role: 'sub' }),
          ...bullets(skin, one.points),
          one.link ? k.t([{ text: one.link.text, href: one.link.href }], { ink: 'accent' }) : null,
        ],
        { gap: 2 },
      ),
      from: 'Own project',
      when: one.dates ?? '',
    })),
    ...work.map((line) => ({
      what: k.stack([k.t([lineRun(line.text)])]),
      from: line.from,
      when: f.jobs[line.job]?.dates ?? '',
    })),
  ];
  return {
    name: f.name,
    pad: [k.spaced(40), 40, k.spaced(36), 40],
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
                      { size: 25, weight: 700, leading: 1.1 },
                      { role: 'title', spot: 'name' },
                    ),
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 11.6, ink: 'soft' },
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
                      { size: 9.2, align: 'right' },
                      { spot: 'contact' },
                    ),
                  ),
                  { part: 'contact' },
                ),
              ],
            ],
            { gap: 14, align: 'bottom' },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text)),
                { gap: 3, part: 'summary', kind: 'summary' },
              )
            : null,
          rows.length > 0
            ? k.stack(
                [
                  k.table({
                    widths: [36, 'fill', 104, 112],
                    head: [head('No.'), head('Piece of work'), head('For'), head('When')],
                    headFill: 'ink',
                    grid: 'rows',
                    pad: [6, 6],
                    rows: rows.map((row, index) => [
                      number(index),
                      row.what,
                      k.t(row.from, { weight: 600 }),
                      k.t(row.when, { size: 8.8, ink: 'mute' }),
                    ]),
                  }),
                ],
                { part: 'projects', kind: 'experience' },
              )
            : null,
          section(
            skin,
            'Roles held',
            f.jobs.map((job) => titleFirst(skin, { ...job, points: [] })),
            'experience',
          ),
          others(skin, f, ['summary', 'jobs', 'projects']),
        ],
        { gap: 15 },
      ),
    ],
  };
}

/** For people who are hired by the piece: who they work for, then each engagement as a record. */
export function freelance(f: Facts, scale: number): Layout {
  const k = kitOf('round', 9.6, 1.42, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.t(title, { size: 9.2, weight: 700, isCaps: true, ink: 'accent' }, { role: 'heading' }),
    head: 7,
    item: 0,
    line: 2.5,
    job: (job) => titleFirst(skin, job),
  };
  const clients = f.special.clients;
  const from =
    clients.length > 0 ? clients : [...new Set(f.jobs.map((job) => job.company ?? job.title))];
  const isNames = clients.length === 0 || clients.every((name) => name.length < 30);
  const record = (title: Run[], under: (string | null)[], when: string | null, lines: string[]) =>
    item(
      k.stack(
        [
          k.cols(
            [
              [
                160,
                k.stack([
                  k.t(title, { size: 13.2, weight: 700, leading: 1.2 }, { role: 'sub' }),
                  ...under
                    .filter((text): text is string => Boolean(text))
                    .map((text, index) =>
                      k.t([{ text, ...(index === 0 ? { spot: 'job' as const } : {}) }], {
                        ink: 'soft',
                      }),
                    ),
                  when ? k.t(when, { ink: 'mute', size: 8.8 }) : null,
                ]),
              ],
              ['fill', k.stack(bullets(skin, lines), { gap: 3 })],
            ],
            { gap: 20 },
          ),
        ],
        { pad: [9, 0, 11, 0], line: { top: edge(0.75) } },
      ),
    );
  return {
    name: f.name,
    pad: [k.spaced(44), 48, k.spaced(40), 48],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: 13.2, weight: 700, ink: 'accent' },
                {
                  role: 'title',
                  spot: 'name',
                  end: f.contact
                    .filter((one) => one.kind !== 'city')
                    .slice(0, 1)
                    .map((one) => ({ text: one.text, spot: 'contact' as const })),
                },
              ),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 27, weight: 700, leading: 1.1 },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
              f.contact.length > 1
                ? k.t(
                    contactRuns(
                      f.contact.filter(
                        (one) => one !== f.contact.find((each) => each.kind !== 'city'),
                      ),
                      '   ',
                    ),
                    { ink: 'soft' },
                    { spot: 'contact' },
                  )
                : null,
            ],
            { gap: 7, part: 'contact' },
          ),
          f.special.next || f.summary.length > 0
            ? k.stack(
                [
                  f.special.next
                    ? k.t(f.special.next, { size: 11.6, weight: 700, leading: 1.45 })
                    : null,
                  ...f.summary.map((text) => k.t(text, { size: 11.2, leading: 1.5 })),
                ],
                { gap: 4, part: 'summary', kind: 'summary' },
              )
            : null,
          from.length > 0
            ? k.stack(
                [
                  k.t(
                    'Worked for',
                    { size: 9.2, weight: 700, isCaps: true, ink: 'accent' },
                    { role: 'heading' },
                  ),
                  isNames
                    ? k.t(from.join('\u00a0 / \u00a0'), { size: 14, weight: 700, leading: 1.45 })
                    : k.stack(
                        from.map((name) => k.t(name, {}, { mark: '•' })),
                        { gap: 2 },
                      ),
                ],
                { gap: 5, fill: 'wash', pad: [12, 16, 12, 16], part: 'extras', kind: 'text' },
              )
            : null,
          f.skills.length > 0
            ? k.stack(
                [
                  skin.heading('What I am hired for'),
                  k.t(f.skills.join('\u00a0 · \u00a0'), { size: 10.4 }),
                ],
                { gap: 5, part: 'skills', kind: 'skills' },
              )
            : null,
          section(
            skin,
            'Engagements',
            f.jobs.map((job) =>
              record(
                [{ text: job.company ?? job.title }],
                [job.company ? job.title : null, job.location],
                job.dates,
                job.points,
              ),
            ),
            'experience',
          ),
          section(
            skin,
            'Projects',
            f.projects.map((one) =>
              record([{ text: one.title }], [one.link?.text ?? null], one.dates, one.points),
            ),
            'projects',
            'text',
          ),
          others({ ...skin, item: 6 }, f, ['summary', 'jobs', 'projects', 'skills', 'clients']),
        ],
        { gap: 18 },
      ),
    ],
  };
}
