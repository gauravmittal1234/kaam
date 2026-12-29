import {
  across,
  comma,
  contactRuns,
  employerFirst,
  item,
  others,
  part,
  projectItem,
  section,
  spokenLine,
  titleFirst,
  where,
  type Skin,
} from '../blocks';
import type { Facts } from '../facts';
import { edge, kitOf } from '../kit';
import type { Layout, Node, StackNode } from '../types';

/** For people who build things: software, products, pictures, words. */

/** Dense, in the letters of a typeset paper. The stack stands on top as a grid of columns. */
export function engineer(f: Facts, scale: number): Layout {
  const k = kitOf('book', 10, 1.24, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.stack([k.t(title, { size: 11.6, isCaps: true, ink: 'accent' }, { role: 'heading' })], {
        pad: [0, 0, 1, 0],
        line: { bottom: edge(0.75, 'ink') },
      }),
    head: 4,
    item: 6,
    line: 1,
    job: (job) => employerFirst(skin, job),
  };
  const groups = f.skillGroups ?? [];
  const fourAcross = across(k, f.skills, 4);
  return {
    name: f.name,
    pad: [k.spaced(34), 40, k.spaced(32), 40],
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
                      { size: 25, weight: 700, leading: 1.05 },
                      { role: 'title', spot: 'name' },
                    ),
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 11.6, isItalic: true },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : null,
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
                      { align: 'right', size: 9.6 },
                      { spot: 'contact' },
                    ),
                  ),
                  { part: 'contact' },
                ),
              ],
            ],
            { gap: 14, align: 'bottom' },
          ),
          groups.length > 0
            ? k.table({
                widths: groups.map(() => 'fill' as const),
                head: groups.map((group) => k.t(group.title, { weight: 700, size: 9.6 })),
                headFill: 'wash',
                grid: 'box',
                pad: [3, 6],
                part: 'skills',
                kind: 'skills',
                rows: [
                  groups.map((group) =>
                    k.stack(group.skills.map((name) => k.t(name, { size: 9.6 }))),
                  ),
                ],
              })
            : section(skin, 'Skills', f.skills.length > 0 ? [item(fourAcross)] : [], 'skills'),
          part(skin, f, 'jobs'),
          section(
            skin,
            'Projects',
            f.projects.map((one) => projectItem(skin, one)),
            'projects',
            'text',
          ),
          part(skin, f, 'studies'),
          others(skin, f, ['summary', 'jobs', 'projects', 'studies', 'skills']),
          part(skin, f, 'summary', 'About'),
        ],
        { gap: 9 },
      ),
    ],
  };
}

/** A thin column of short facts, a wide one of work, under one large centred name. */
export function columns(f: Facts, scale: number): Layout {
  const k = kitOf('office', 10.4, 1.28, scale);
  const skin: Skin = {
    k,
    heading: (title) =>
      k.t(title, { size: 13.2, isCaps: true, ink: 'accent' }, { role: 'heading' }),
    head: 4,
    item: 8,
    line: 1.5,
    job: (job) =>
      item(
        k.stack([
          k.t(
            [
              { text: job.company ?? job.title, weight: 700, size: k.sized(11.6) },
              ...(job.company
                ? [
                    { text: '  |  ', ink: 'mute' as const },
                    { text: job.title, spot: 'job' as const },
                  ]
                : []),
            ],
            {},
            { role: 'sub' },
          ),
          where(job.dates, job.location)
            ? k.t(where(job.dates, job.location), { size: 9.2, ink: 'mute' })
            : null,
        ]),
        job.points.map((text) => k.t([{ text, spot: 'line' }], {}, { mark: '•' })),
      ),
  };
  const links = f.contact.filter((one) => one.kind === 'link');
  const reach = f.contact.filter((one) => one.kind !== 'link');
  const list = (lines: string[]) => [
    item(
      k.stack(
        lines.map((text) => k.t(text)),
        { gap: 1 },
      ),
    ),
  ];
  const left = [
    section(
      skin,
      'Education',
      f.studies.map((one) =>
        item(
          k.stack([
            one.place ? k.t(one.place, { weight: 700 }) : null,
            k.t(one.title),
            where(one.dates, one.marks)
              ? k.t(where(one.dates, one.marks), { size: 9.2, ink: 'mute' })
              : null,
          ]),
        ),
      ),
      'education',
    ),
    links.length > 0
      ? section(
          skin,
          'Links',
          [
            item(
              k.stack(
                links.map((one) =>
                  k.t([{ text: one.text, ...(one.href ? { href: one.href } : {}) }]),
                ),
              ),
            ),
          ],
          'contact',
        )
      : null,
    f.skillGroups
      ? section(
          skin,
          'Skills',
          f.skillGroups.map((group) =>
            item(k.stack([k.t(group.title, { weight: 700 }), k.t(group.skills.join(' • '))])),
          ),
          'skills',
        )
      : f.skills.length > 0
        ? section(skin, 'Skills', list(f.skills), 'skills')
        : null,
    f.languages.length > 0 ? section(skin, 'Languages', list(f.languages), 'extras', 'text') : null,
    f.certificates.length > 0
      ? section(skin, 'Courses', list(f.certificates), 'extras', 'text')
      : null,
  ].filter((node): node is StackNode => node !== null);
  const right = [
    part(skin, f, 'jobs'),
    section(
      skin,
      'Projects',
      f.projects.map((one) => projectItem(skin, one)),
      'projects',
      'text',
    ),
    ...others(skin, f, [
      'summary',
      'jobs',
      'projects',
      'studies',
      'skills',
      'languages',
      'certificates',
    ]),
  ];
  return {
    name: f.name,
    pad: [k.spaced(36), 38, k.spaced(32), 38],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: f.name.length > 24 ? 27 : 36, align: 'centre', leading: 1.05 },
                { role: 'title', spot: 'name' },
              ),
              f.headline
                ? k.t(
                    f.headline,
                    { size: 12, align: 'centre', ink: 'accent' },
                    { role: 'subtitle', spot: 'headline' },
                  )
                : null,
              reach.length > 0
                ? k.t(
                    contactRuns(reach, '  |  '),
                    { align: 'centre', ink: 'soft' },
                    { spot: 'contact' },
                  )
                : null,
            ],
            { gap: 3, pad: [0, 0, 9, 0], line: { bottom: edge(0.5) }, part: 'contact' },
          ),
          left.length > 0
            ? k.cols(
                [
                  [160, k.stack(left, { gap: 15 })],
                  ['fill', k.stack(right, { gap: 13 })],
                ],
                { gap: 22 },
              )
            : k.stack(right, { gap: 13 }),
          part(skin, f, 'summary', 'About'),
        ],
        { gap: 12 },
      ),
    ],
  };
}

/** The name as large as the page allows, then the work, numbered, with everything else small. */
export function portfolio(f: Facts, scale: number): Layout {
  const k = kitOf('round', 9.6, 1.45, scale);
  const skin: Skin = {
    k,
    heading: (title) => k.t(title, { size: 9.6, weight: 700, ink: 'accent' }, { role: 'heading' }),
    head: 5,
    item: 8,
    line: 2.5,
    job: (job) => titleFirst(skin, job),
  };
  const long = Math.max(...f.name.split(' ').map((word) => word.length), 1);
  const big = f.name.length > 28 || long > 14 ? 33 : f.name.length > 16 ? 54 : 68;
  const links = f.contact.filter((one) => one.kind === 'link');
  const reach = f.contact.filter((one) => one.kind !== 'link');
  const work = [
    ...f.projects.map((one) => ({
      title: one.title,
      spot: false,
      under: where(one.link?.text ?? null, one.dates),
      lines: one.points,
      name: 'projects',
    })),
    ...f.jobs.map((job) => ({
      title: job.title,
      spot: true,
      under: where(comma(job.company, job.location), job.dates),
      lines: job.points,
      name: 'experience',
    })),
  ];
  const foot = [
    part(skin, f, 'skills', 'Tools and skills'),
    part(skin, f, 'studies', 'Studied'),
    part(skin, f, 'languages', 'Languages'),
  ].filter((node) => node !== null);
  return {
    name: f.name,
    pad: [k.spaced(36), 40, k.spaced(34), 40],
    base: k.base,
    sheets: [
      k.stack(
        [
          k.stack(
            [
              k.t(
                f.name,
                { size: big, weight: 700, ink: 'accent', leading: 0.95 },
                { role: 'title', spot: 'name' },
              ),
              k.cols(
                [
                  [
                    'fill',
                    f.headline
                      ? k.t(
                          f.headline,
                          { size: 15, weight: 700, leading: 1.25 },
                          { role: 'subtitle', spot: 'headline' },
                        )
                      : k.stack([]),
                  ],
                  [
                    200,
                    k.stack([
                      ...links.map((one) =>
                        k.t(
                          [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                          { size: 11.6, weight: 700, ink: 'accent' },
                          { spot: 'contact' },
                        ),
                      ),
                      ...reach.map((one) =>
                        k.t(
                          [{ text: one.text, ...(one.href ? { href: one.href } : {}) }],
                          {},
                          { spot: 'contact' },
                        ),
                      ),
                    ]),
                  ],
                ],
                { gap: 24 },
              ),
            ],
            { gap: 12, part: 'contact' },
          ),
          f.summary.length > 0
            ? k.stack(
                f.summary.map((text) => k.t(text, { size: 13.2, leading: 1.45 })),
                { gap: 4, part: 'summary', kind: 'summary' },
              )
            : null,
          k.stack(
            work.map((one, index) =>
              k.stack(
                [
                  k.cols(
                    [
                      [
                        60,
                        k.t(String(index + 1).padStart(2, '0'), {
                          size: 33,
                          weight: 700,
                          ink: 'accent',
                          leading: 1,
                        }),
                      ],
                      [
                        'fill',
                        k.stack(
                          [
                            k.t(
                              [{ text: one.title, ...(one.spot ? { spot: 'job' as const } : {}) }],
                              { size: 14, weight: 700, leading: 1.2 },
                              { role: 'sub' },
                            ),
                            one.under ? k.t(one.under, { ink: 'mute' }) : null,
                            ...one.lines.map((text) => k.t([{ text, spot: 'line' }])),
                          ],
                          { gap: 3 },
                        ),
                      ],
                    ],
                    { gap: 12 },
                  ),
                ],
                {
                  pad: [10, 0, 12, 0],
                  line: { top: edge(2, 'accent') },
                  part: one.name,
                  kind: one.name === 'projects' ? 'text' : 'experience',
                },
              ),
            ),
          ),
          foot.length > 0
            ? k.cols(
                foot.map((node) => ['fill', node as Node]),
                { gap: 24 },
              )
            : null,
          others(skin, f, ['summary', 'jobs', 'projects', 'studies', 'skills', 'languages']),
        ],
        { gap: 20 },
      ),
    ],
  };
}
