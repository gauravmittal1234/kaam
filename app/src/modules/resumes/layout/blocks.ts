import type { ContactItem } from '../types';
import type { FactJob, FactProject, Facts, FactStudy } from './facts';
import type { Kit, Style } from './kit';
import type { Node, Run, StackNode, TextNode } from './types';

/** Parts that more than one template is put together from. */

/** Something that begins with what must stay beside its heading. */
export interface Item {
  first: Node;
  rest: Node[];
}
export const item = (first: Node, ...rest: (Node | null | false | Node[])[]): Item => ({
  first,
  rest: rest.flat().filter((node): node is Node => Boolean(node)),
});

/** How one template writes the parts all templates have. */
export interface Skin {
  k: Kit;
  heading: (title: string) => Node;
  /** Between a heading and what is under it, between two items, and between the lines of one. */
  head: number;
  item: number;
  line: number;
  bullet?: string;
  job: (job: FactJob) => Item;
}

export const lineRun = (text: string): Run => ({ text, spot: 'line' });
export const bullet = (
  skin: Pick<Skin, 'k' | 'bullet'>,
  text: string,
  style: Style = {},
): TextNode => skin.k.t([lineRun(text)], style, { mark: skin.bullet ?? '•' });
export const bullets = (skin: Pick<Skin, 'k' | 'bullet'>, lines: string[]) =>
  lines.map((text) => bullet(skin, text));

/** A heading that is never left alone at the foot of a page. */
export function section(
  skin: Pick<Skin, 'k' | 'heading' | 'head' | 'item' | 'line'>,
  title: string,
  items: Item[],
  part: string,
  kind = part,
): StackNode | null {
  const [first, ...rest] = items;
  if (!first) return null;
  const { k } = skin;
  const [start, more] = headOf(first.first);
  return k.stack(
    [
      k.stack(
        [
          k.stack(
            [k.stack([skin.heading(title), start], { gap: skin.head, isWhole: true }), more],
            { gap: 0 },
          ),
          first.rest,
        ],
        { gap: skin.line },
      ),
      ...rest.map((one) => whole(skin, one)),
    ],
    { gap: skin.item, part, kind },
  );
}
/** A long table stays with its heading by its first row alone. */
export function headOf(node: Node): [Node, Node | null] {
  if (node.t !== 'table' || node.rows.length < 2) return [node, null];
  const { head: _head, ...rest } = node;
  return [
    { ...node, rows: node.rows.slice(0, 1) },
    { ...rest, rows: node.rows.slice(1), isRest: true },
  ];
}
/** One item on its own: its first two lines stay together. */
export function whole({ k, line }: Pick<Skin, 'k' | 'line'>, { first, rest }: Item): StackNode {
  const [next, ...others] = rest;
  return k.stack([k.stack([first, next], { gap: line, isWhole: true }), others], { gap: line });
}

export const contactRuns = (items: ContactItem[], between: string): Run[] =>
  items.flatMap((one, index) => [
    ...(index > 0 ? [{ text: ` ${between.trim() || '·'} `, ink: 'mute' as const }] : []),
    { text: one.text, ...(one.href ? { href: one.href } : {}) },
  ]);

export const where = (...parts: (string | null)[]) => parts.filter(Boolean).join(' · ');
export const comma = (...parts: (string | null)[]) => parts.filter(Boolean).join(', ');

/** Title and dates, then the employer. */
export function titleFirst(
  skin: Pick<Skin, 'k' | 'bullet' | 'line'>,
  job: FactJob,
  size?: number,
): Item {
  const { k } = skin;
  const place = where(job.company, job.location);
  return item(
    k.stack([
      k.t(
        [{ text: job.title, weight: 600, spot: 'job', ...(size ? { size: k.sized(size) } : {}) }],
        {},
        { end: job.dates ? [{ text: job.dates, ink: 'mute' }] : null, role: 'sub' },
      ),
      place ? k.t(place, { ink: 'soft' }) : null,
    ]),
    bullets(skin, job.points),
  );
}
/** Employer and place, then the title and the dates. */
export function employerFirst(skin: Pick<Skin, 'k' | 'bullet' | 'line'>, job: FactJob): Item {
  const { k } = skin;
  if (!job.company) return titleFirst(skin, job);
  return item(
    k.stack([
      k.t([{ text: job.company, weight: 700 }], {}, { end: job.location, role: 'sub' }),
      k.t([{ text: job.title, isItalic: true, spot: 'job' }], {}, { end: job.dates }),
    ]),
    bullets(skin, job.points),
  );
}

export function projectItem(skin: Pick<Skin, 'k' | 'bullet' | 'line'>, project: FactProject): Item {
  const { k } = skin;
  return item(
    k.stack([
      k.t(
        [{ text: project.title, weight: 600 }],
        {},
        { end: project.dates ? [{ text: project.dates, ink: 'mute' }] : null, role: 'sub' },
      ),
      project.link
        ? k.t([{ text: project.link.text, href: project.link.href, ink: 'accent' }])
        : null,
    ]),
    bullets(skin, project.points),
  );
}
export function studyItem({ k }: Pick<Skin, 'k'>, study: FactStudy): Item {
  const about = where(study.place, study.marks);
  return item(
    k.stack([
      k.t(
        [{ text: study.title, weight: 600 }],
        {},
        { end: study.dates ? [{ text: study.dates, ink: 'mute' }] : null, role: 'sub' },
      ),
      about ? k.t(about, { ink: 'soft' }) : null,
    ]),
  );
}

/** "English, fluent": the comma is theirs, so it cannot also part the languages. */
export const spokenLine = (languages: string[]) =>
  languages.join(languages.some((line) => line.includes(',')) ? '; ' : ', ');

export type PartName =
  | 'summary'
  | 'jobs'
  | 'projects'
  | 'studies'
  | 'skills'
  | 'achievements'
  | 'certificates'
  | 'languages'
  | 'responsibilities'
  | 'publications'
  | 'teaching'
  | 'clients'
  | 'licences';

const TITLES: Record<PartName, string> = {
  summary: 'Summary',
  jobs: 'Experience',
  projects: 'Projects',
  studies: 'Education',
  skills: 'Skills',
  achievements: 'Achievements',
  certificates: 'Certificates',
  languages: 'Languages',
  responsibilities: 'Positions of responsibility',
  publications: 'Publications',
  teaching: 'Teaching',
  clients: 'Clients',
  licences: 'Licences',
};

/**
 * One of the parts all resumes have, the way this template writes them. Null when there is nothing
 * to say. `title` in a template's own words; every other part keeps a plain name.
 */
export function part(skin: Skin, f: Facts, name: PartName, title = TITLES[name]): StackNode | null {
  const { k } = skin;
  const list = (lines: string[]) =>
    section(
      skin,
      title,
      lines.length > 0 ? [item(k.stack(bullets(skin, lines), { gap: skin.line }))] : [],
      'extras',
      'text',
    );
  switch (name) {
    case 'summary':
      return section(
        skin,
        title,
        f.summary.map((text) => item(k.t(text))),
        'summary',
      );
    case 'jobs':
      return section(skin, title, f.jobs.map(skin.job), 'experience');
    case 'projects':
      return section(
        skin,
        title,
        f.projects.map((one) => projectItem(skin, one)),
        'projects',
        'text',
      );
    case 'studies':
      return section(
        skin,
        title,
        f.studies.map((one) => studyItem(skin, one)),
        'education',
      );
    case 'skills':
      return section(
        skin,
        title,
        f.skills.length > 0 ? [item(k.t(f.skills.join(', ')))] : [],
        'skills',
      );
    case 'achievements':
      return list(f.achievements);
    case 'certificates':
      return list(f.certificates);
    case 'languages':
      return section(
        skin,
        title,
        f.languages.length > 0 ? [item(k.t(spokenLine(f.languages)))] : [],
        'extras',
        'text',
      );
    case 'responsibilities':
      return list(f.special.responsibilities);
    case 'publications':
      return list(f.special.publications);
    case 'teaching':
      return list(f.special.teaching);
    case 'clients':
      return list(f.special.clients);
    case 'licences':
      return list(
        f.special.licences.map((one) =>
          comma(one.name, one.number, one.issuer, one.until && `valid until ${one.until}`),
        ),
      );
  }
}

const EVERY: PartName[] = [
  'summary',
  'jobs',
  'projects',
  'studies',
  'skills',
  'responsibilities',
  'achievements',
  'publications',
  'teaching',
  'clients',
  'licences',
  'certificates',
  'languages',
];
/** Whatever this template has not placed itself, so that nothing typed is lost without a word. */
export const others = (skin: Skin, f: Facts, placed: PartName[]): (StackNode | null)[] =>
  EVERY.filter((name) => !placed.includes(name)).map((name) => part(skin, f, name));

/** Short names in columns, read line by line. */
export function across(k: Kit, names: string[], columns: number): StackNode {
  return k.stack(
    Array.from({ length: Math.ceil(names.length / columns) }, (_, row) =>
      k.cols(
        Array.from({ length: columns }, (__, col) => {
          const name = names[row * columns + col];
          return ['fill', name ? k.t(name, {}, { mark: '•' }) : k.t(' ')];
        }),
        { gap: 12 },
      ),
    ),
    { gap: 2 },
  );
}
