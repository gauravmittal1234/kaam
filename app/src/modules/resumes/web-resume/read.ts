import { figureStrength, strongestLines } from '../figures';
import { safeLink, type ContactItem, type ResumeDocument } from '../types';

/**
 * A resume document, read once for the page: which lines carry a figure, when each job was, what
 * the first sentence is. Everything here is cut out of the person's own words or counted from
 * their own dates.
 */

/** One line of work, as the person wrote it. */
export interface WebLine {
  /** Its own name on the page: "work-1-2" is the second line of the first job. */
  id: string;
  text: string;
  /** The part of the line that is a figure: "31% to 22%". Always the person's own characters. */
  figure: string | null;
  /** The keys of the skills it names. */
  shows: string[];
}
export interface WebJob {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  dates: string | null;
  /** Years with a fraction for the month. Null when the dates do not say. */
  start: number | null;
  end: number | null;
  isNow: boolean;
  /** "2 yrs 9 mos". Only when both ends name a month, so it is never a guess. */
  length: string | null;
  /** Where it can be seen, when they gave an address. */
  link: { text: string; href: string } | null;
  lines: WebLine[];
  /** The keys of the skills that its title or its lines name. */
  shows: string[];
}
/** A line that carries a figure, and the job it is from. */
export interface WebResult {
  line: WebLine;
  job: WebJob;
}
export interface WebStudy {
  id: string;
  title: string;
  place: string | null;
  dates: string | null;
  start: number | null;
  end: number | null;
  marks: string | null;
}
/** A skill, and every line of theirs that names it. */
export interface WebSkill {
  key: string;
  name: string;
  proof: WebResult[];
}
export interface WebList {
  title: string;
  isList: boolean;
  lines: { text: string; from: string | null }[];
}
/** The parts between the opening of a page and its end, in the order they are to stand in. */
export type WebPart = 'opening' | 'jobs' | 'projects' | 'skills' | 'studies' | `list${number}`;
export interface WebDoc {
  name: string;
  /** The name is long, so its letters are smaller. */
  size: 's' | 'm' | 'l' | 'xl';
  /** Letters in its longest word. */
  longest: number;
  /** In a script the page's own fonts do not have. */
  isOtherScript: boolean;
  headline: string | null;
  /** What they typed themselves about what they look for. Never worked out. */
  note: string | null;
  /** The job they are in, when their dates say so. */
  now: WebJob | null;
  /** "10 years", counted from the months of their jobs. Null when a job does not say when. */
  worked: string | null;
  contact: ContactItem[];
  order: WebPart[];
  /** The summary: its first sentence, and what follows as paragraphs. */
  opening: { title: string; first: string; rest: string[] } | null;
  /** The strongest lines of all jobs, best first. Empty when there is too little to choose from. */
  results: WebResult[];
  jobs: { title: string; items: WebJob[] } | null;
  projects: { title: string; items: WebJob[] } | null;
  studies: { title: string; items: WebStudy[] } | null;
  /** `proven`: named in their own lines. `others`: only on their list of skills. */
  skills: { title: string; proven: WebSkill[]; others: string[] } | null;
  lists: WebList[];
  /** Told by the person with its problem, what they did and what came of it. */
  stories: NonNullable<ResumeDocument['stories']>;
}

const UNIT = String.raw`(?:\s?(?:%|x\b|lakhs?\b|crores?\b|cr\b|lpa\b|k\b|mn?\b|million\b|billion\b|bn\b|per ?cent\b)(?:\s(?:crores?|lakhs?)\b)?)`;
const MONEY = String.raw`(?:₹|\$|€|£|\brs\.?\s?|\binr\s?|\busd\s?)`;
const AMOUNT = String.raw`\d+(?:[.,]\d+)*`;
const ONE = `${MONEY}?\\s?${AMOUNT}${UNIT}?\\+?`;
const isStrong = (text: string) => new RegExp(`${MONEY}\\s?\\d|\\d${UNIT}`, 'i').test(text);
const FROM_TO = new RegExp(`(?<![\\p{L}\\d.,/-])${ONE}\\s(?:to)\\s${ONE}(?![\\p{L}\\d/])`, 'iu');
/** "from 11 days to 4 days": the same unit twice. "3 days to 4 hours" is kept whole. */
const FROM_TO_UNIT = new RegExp(
  `(?<![\\p{L}\\d.,/-])${AMOUNT}\\s(\\p{L}{2,9})\\sto\\s${AMOUNT}(?:\\s\\1|\\s(?:second|minute|hour|day|week|month|year)s?)?(?![\\p{L}\\d/])`,
  'iu',
);
const STRONG = new RegExp(
  `(?<![\\p{L}\\d.,/])[+-]?(?:${MONEY}\\s?${AMOUNT}${UNIT}?|${AMOUNT}${UNIT})\\+?(?![\\p{L}\\d/])`,
  'iu',
);
const CHANGE = /\b(?:doubled|tripled|trebled|quadrupled|halved|ten-?fold|two-?fold|three-?fold)\b/i;
const COUNT = /(?<![\p{L}\d.,/-])\d+(?:[.,]\d+)*\+?(?![\p{L}\d/]|\s?-)/gu;
const NAMED =
  /\b(?:java|python|php|angular|vue|web|html|css|ios|android|iso|sap|phase|level|tier|version|v|q|class|grade|top|section|article|no\.?)\s?$/i;
const isYear = (text: string) => /^(?:19|20)\d\d$/.test(text);

/** The figure a line turns on, exactly as it is written there. Null when there is none to show. */
export function cutFigure(line: string): string | null {
  if (figureStrength(line) === 0) return null;
  const span = (FROM_TO.exec(line) ?? FROM_TO_UNIT.exec(line))?.[0].trim();
  if (span && !/\b(?:19|20)\d\d\b/.test(span)) return span;
  const strong = STRONG.exec(line)?.[0].trim();
  if (strong && isStrong(strong)) return strong;
  const change = CHANGE.exec(line)?.[0];
  if (change) return change;
  for (const match of line.matchAll(COUNT)) {
    if (!isYear(match[0]) && !NAMED.test(line.slice(0, match.index))) return match[0];
  }
  return null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const POINT = /(?:\b([a-z]{3})[a-z]*\.?\s)?\b((?:19|20)\d\d)\b/gi;

function readDates(dates: string | null, now: number) {
  const none = { start: null, end: null, isNow: false, length: null };
  if (!dates) return none;
  const points = [...dates.matchAll(POINT)].map((match) => {
    const month = MONTHS.indexOf((match[1] ?? '').toLowerCase());
    return { hasMonth: month >= 0, at: Number(match[2]) + Math.max(0, month) / 12 };
  });
  const first = points[0];
  if (!first) return none;
  const isNow = /\bpresent\b/i.test(dates);
  const last = isNow ? { hasMonth: true, at: now } : (points[1] ?? null);
  const months =
    last?.hasMonth && first.hasMonth ? Math.round((last.at - first.at) * 12) + 1 : null;
  const parts = months
    ? [[Math.floor(months / 12), 'yr'] as const, [months % 12, 'mo'] as const].flatMap(
        ([count, unit]) => (count > 0 ? [`${count} ${unit}${count > 1 ? 's' : ''}`] : []),
      )
    : [];
  return {
    start: first.at,
    end: last ? Math.max(last.at, first.at) : null,
    isNow,
    length: months && months > 0 && months < 720 ? parts.join(' ') : null,
  };
}

const letters = (text: string): string[] =>
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].map(
        (part) => part.segment,
      )
    : [...text];

/** The first sentence and the rest. A short start such as "B.E." or "Dr." is not a sentence. */
export function splitOpening(text: string): [string, string] {
  for (const match of text.matchAll(/[.!?।]\s+(?=\S)/g)) {
    const end = match.index + 1;
    if (
      end >= 24 &&
      !/\b(?:[A-Z]|Dr|Mr|Ms|Mrs|St|No|Pvt|Ltd|Inc|Co|vs|e\.g|i\.e)\.$/.test(text.slice(0, end))
    )
      return [text.slice(0, end), text.slice(match.index + match[0].length)];
  }
  return [text, ''];
}

/** How many results the first screen has room for. */
const MOST_RESULTS = 3;
/** With fewer lines than this the work itself is on the first screen, and nothing is said twice. */
const ENOUGH_LINES = 5;

export function readDocument(document: ResumeDocument, today = new Date()): WebDoc {
  const now = today.getUTCFullYear() + today.getUTCMonth() / 12;
  const doc: WebDoc = {
    ...nameOf(document.name),
    headline: document.headline,
    // Set beside the words "Looking for", so it does not begin with them as well.
    note: document.note ? document.note.replace(/^\s*looking for:?\s+(?=\S)/i, '') : null,
    now: null,
    worked: null,
    contact: document.contact,
    order: [],
    opening: null,
    results: [],
    jobs: null,
    projects: null,
    studies: null,
    skills: null,
    lists: [],
    stories: document.stories ?? [],
  };
  const names = document.sections.flatMap((section) =>
    section.kind === 'skills'
      ? section.skills
      : section.kind === 'proof'
        ? section.skills.map((skill) => skill.name)
        : [],
  );
  const skills = [...new Map(names.map((name) => [name.toLowerCase(), name])).values()].map(
    (name, at) => ({ key: `s${at}`, name, isIn: finderOf(name) }),
  );
  const shownIn = (text: string) =>
    skills.filter((skill) => skill.isIn(text) !== null).map((skill) => skill.key);

  const addList = (list: WebList) => {
    doc.order.push(`list${doc.lists.length}`);
    doc.lists.push(list);
  };
  for (const section of document.sections) {
    switch (section.kind) {
      case 'summary': {
        const [first = '', ...rest] = section.paragraphs;
        const [opening, more] = splitOpening(first);
        if (!doc.opening && opening) {
          doc.opening = {
            title: section.title,
            first: opening,
            rest: [more, ...rest].filter(Boolean),
          };
          doc.order.push('opening');
        } else {
          addList(asList(section.title, section.paragraphs, false));
        }
        break;
      }
      case 'experience': {
        const part = /project/i.test(section.title) ? 'projects' : 'jobs';
        const before = doc[part]?.items.length ?? 0;
        const items = section.jobs.map((job, at): WebJob => {
          const id = `${part === 'jobs' ? 'work' : 'project'}-${before + at + 1}`;
          return {
            id,
            title: job.title,
            company: job.company,
            location: job.location,
            dates: job.dates,
            ...readDates(job.dates, now),
            link: job.link ?? (part === 'projects' ? addressIn(job.company) : null),
            lines: job.points.map((text, line) => ({
              id: `${id}-${line + 1}`,
              text,
              figure: cutFigure(text),
              shows: shownIn(text),
            })),
            shows: shownIn([job.title, ...job.points].join('\n')),
          };
        });
        const known = doc[part];
        if (known) known.items.push(...items);
        else {
          doc[part] = { title: section.title, items };
          doc.order.push(part);
        }
        break;
      }
      case 'education': {
        const before = doc.studies?.items.length ?? 0;
        const items = section.entries.map((entry, at) => {
          const { start, end } = readDates(entry.dates, now);
          return {
            id: `study-${before + at + 1}`,
            title: entry.title,
            place: entry.place,
            dates: entry.dates,
            // A course can end in the future, and the page shows no year that has not come.
            start: start === null ? null : Math.min(start, now),
            end: end === null ? null : Math.min(end, now),
            marks: entry.marks || null,
          };
        });
        if (doc.studies) doc.studies.items.push(...items);
        else {
          doc.studies = { title: section.title, items };
          doc.order.push('studies');
        }
        break;
      }
      case 'skills':
      case 'proof':
        if (!doc.skills) {
          doc.skills = { title: section.title, proven: [], others: [] };
          doc.order.push('skills');
        }
        break;
      case 'results':
        addList({
          title: section.title,
          isList: true,
          lines: section.items.map(({ text, from }) => ({ text, from })),
        });
        break;
      case 'text':
        addList(asList(section.title, section.lines, section.isList === true));
    }
  }
  const jobs = doc.jobs?.items ?? [];
  const all = [...jobs, ...(doc.projects?.items ?? [])];
  doc.now = jobs.find((job) => job.isNow) ?? null;
  doc.worked = workedIn(jobs);
  if (doc.skills) {
    for (const { key, name } of skills) {
      const proof = all.flatMap((job) =>
        job.lines.filter((line) => line.shows.includes(key)).map((line) => ({ line, job })),
      );
      if (proof.length > 0) doc.skills.proven.push({ key, name, proof });
      else doc.skills.others.push(name);
    }
  }
  if (all.reduce((sum, job) => sum + job.lines.length, 0) >= ENOUGH_LINES)
    doc.results = strongest(all).slice(0, MOST_RESULTS);
  return doc;
}

/** The lines that carry a figure, the strongest first, and no more than two of one job. */
export function strongest(jobs: WebJob[]): WebResult[] {
  return strongestLines(jobs.map((job) => ({ points: job.lines.map((line) => line.text) })))
    .map(({ job: at, point }) => {
      const job = jobs[at] as WebJob;
      return { job, line: job.lines[point] as WebLine };
    })
    .filter(({ line }) => line.figure !== null);
}

/** Words of everyday English that are also the name of a tool: these count only as written. */
const ALSO_A_WORD =
  /^(?:access|airflow|chef|dart|excel|express|fiber|flask|flink|gin|go|helm|hive|jest|linear|make|node|notion|oracle|puppet|r|c|react|ruby|rust|salt|segment|sentry|sketch|slack|spark|spring|swift|teams|word)$/i;
/** Where a text names a skill: only the name itself, or its plural. Never something like it. */
export function finderOf(skill: string): (text: string) => [from: number, to: number] | null {
  const word = skill.trim().replace(/(?<=[^s\d\W]{4})s$/, '');
  const exact = ALSO_A_WORD.test(skill.trim()) || skill.trim().length < 3;
  const name = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  // "Mentoring" is also shown by "Mentored 5 engineers". "Accounted for" is not accounting.
  const past = /^(?!account)\p{L}{5,}ing$/iu.test(word) ? `|${name.slice(0, -3)}ed` : '';
  const find = new RegExp(
    `(?<![\\p{L}\\p{M}\\d])(?:${name}s?${past})(?![\\p{L}\\p{M}\\d+#]|[ -]to[ -])`,
    exact ? 'u' : 'iu',
  );
  return (text) => {
    const found = word ? find.exec(text) : null;
    return found ? [found.index, found.index + found[0].length] : null;
  };
}

/** Years of work, with no month counted twice. Null when a job does not name its months. */
function workedIn(jobs: WebJob[]): string | null {
  const spans = jobs.map((job) => (job.length ? [job.start, job.end] : null));
  if (spans.length === 0 || spans.includes(null)) return null;
  const months = new Set<number>();
  for (const span of spans as [number, number][])
    for (let at = Math.round(span[0] * 12); at <= Math.round(span[1] * 12); at += 1) months.add(at);
  const years = Math.floor(months.size / 12);
  if (years > 0) return `${years} ${years === 1 ? 'year' : 'years'}`;
  return `${months.size} ${months.size === 1 ? 'month' : 'months'}`;
}

/**
 * A line in two: what came of it, and how. Cut where the person wrote "by doing", "with" or a
 * semicolon, and only when the figure is in one of the halves. Null when it does not come apart.
 */
export function halvesOf({ text, figure }: WebLine): { came: string; did: string } | null {
  if (!figure) return null;
  const at = text.indexOf(figure);
  const [first = '', second = '', ...more] = text.split(/;\s+/);
  if (second && more.length === 0)
    return first.includes(figure) ? { came: first, did: second } : { came: second, did: first };
  const how = /\s(?=(?:by\s\p{L}+ing|with|through|after)\s)/u.exec(text.slice(at + figure.length));
  if (!how) return null;
  const cut = at + figure.length + how.index;
  return { came: text.slice(0, cut), did: text.slice(cut + 1) };
}

/** Copies published before projects had a link of their own keep the address as the company. */
function addressIn(text: string | null) {
  const href = text ? safeLink(text) : null;
  return text && href ? { text, href } : null;
}

const asList = (title: string, lines: string[], isList: boolean): WebList => ({
  title,
  isList,
  lines: lines.map((text) => ({ text, from: null })),
});

function nameOf(name: string) {
  const count = letters(name).length;
  const longest = Math.max(1, ...name.split(/\s+/).map((word) => letters(word).length));
  const wide = Math.max(count, longest * 1.7);
  return {
    name,
    size: wide <= 16 ? 's' : wide <= 24 ? 'm' : wide <= 36 ? 'l' : 'xl',
    longest,
    isOtherScript: /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(name),
  } as const;
}

/** What a figure says, for a picture of it. Read from the words around it, and null when unsure. */
export type Chart =
  /** "from 31% to 22%" */
  | { kind: 'change'; from: number; to: number; unit: string }
  /** "down by 38%": against the same thing before, set to a hundred. */
  | { kind: 'grew' | 'fell'; by: number }
  /** "10x", "doubled", "halved" */
  | { kind: 'times'; by: number };

const amountOf = (text: string) => {
  const found = /\d+(?:,\d+)*(?:\.\d+)?/.exec(text)?.[0];
  return found ? Number(found.replaceAll(',', '')) : Number.NaN;
};
const WORD_TIMES: Record<string, number> = {
  doubled: 2,
  twofold: 2,
  tripled: 3,
  trebled: 3,
  threefold: 3,
  quadrupled: 4,
  tenfold: 10,
  halved: 0.5,
};
const UP =
  /\b(?:grew|grow|grown|raised|increased|increase|lifted|improved|boosted|up|higher|added|gained|expanded)\b/i;
const DOWN =
  /\b(?:cut|reduced|reduce|lowered|down|decreased|dropped|brought down|shrank|saved|fewer|less|slashed|trimmed)\b/i;

export function chartOf({ figure, text }: Pick<WebLine, 'figure' | 'text'>): Chart | null {
  if (!figure) return null;
  const [from, to] = figure.split(/\sto\s/i);
  if (from && to) {
    const unitOf = (part: string) => part.replace(/[\d.,\s]/g, '').toLowerCase();
    // "4 lakh to 40 lakh" is one unit, "3 days to 4 hours" is not, and "4 to 9 days" names it once.
    if (
      unitOf(from) &&
      unitOf(to) &&
      unitOf(from).replace(/s$/, '') !== unitOf(to).replace(/s$/, '')
    )
      return null;
    const [before, after] = [amountOf(from), amountOf(to)];
    return before > 0 && after >= 0
      ? { kind: 'change', from: before, to: after, unit: unitOf(to) || unitOf(from) }
      : null;
  }
  const word = WORD_TIMES[figure.toLowerCase().replace('-', '')];
  if (word) return { kind: 'times', by: word };
  if (/\dx$/i.test(figure)) {
    const by = amountOf(figure);
    return by > 1 && by <= 100 ? { kind: 'times', by } : null;
  }
  if (/%|per ?cent/i.test(figure)) {
    const value = amountOf(figure);
    const before = text.slice(0, text.indexOf(figure));
    const isBy = /\bby\s*(?:about|over|nearly|almost|around)?\s*$/i.test(before);
    if (isBy && DOWN.test(before) && !UP.test(before) && value <= 100)
      return { kind: 'fell', by: value };
    if (isBy && UP.test(before) && !DOWN.test(before) && value <= 900)
      return { kind: 'grew', by: value };
  }
  // A level, a sum or a number of people: there is nothing before it to draw it against.
  return null;
}
