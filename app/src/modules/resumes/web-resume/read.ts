import { figureStrength, MAX_RESULTS, strongestLines } from '../figures';
import { safeLink, type ContactItem, type ResumeDocument } from '../types';

/**
 * A resume document, read once for the page: which lines carry a figure, when each job was, what
 * the first sentence is. Everything here is cut out of the person's own words or counted from
 * their own dates. Each line is given out exactly once, so no design says a thing twice.
 */

export interface Figure {
  /** The part of the line set large: "31% to 22%". Always the person's own characters. */
  figure: string;
  text: string;
  /** Where it was done. Null when it stands under its own job. */
  from: string | null;
}
export interface WebJob {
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
  lead: Figure | null;
  points: string[];
}
export interface WebStudy {
  title: string;
  place: string | null;
  dates: string | null;
  start: number | null;
  end: number | null;
  marks: string | null;
}
/** A stretch of time to be drawn: a job, or a course of study. */
export interface WebTime {
  label: string;
  start: number;
  end: number;
  isNow: boolean;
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
  words: string[];
  initials: string;
  /** How wide the name is: a class name for its size. */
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
  contact: ContactItem[];
  order: WebPart[];
  /** The summary: its first sentence, and what follows as paragraphs. */
  opening: { title: string; first: string; rest: string[] } | null;
  figures: Figure[];
  jobs: { title: string; items: WebJob[] } | null;
  projects: { title: string; items: WebJob[] } | null;
  studies: { title: string; items: WebStudy[] } | null;
  skills: { title: string; names: string[] } | null;
  lists: WebList[];
  /** The jobs that say when, newest first, and the studies with them. */
  times: { jobs: WebTime[]; studies: WebTime[] };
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

/**
 * `top`: the strongest lines of all jobs leave them for a place of their own (a job always keeps
 * one line at least). `each`: every job leads with its own strongest line. `none`: no line moves.
 */
export type Pull = 'top' | 'each' | 'none';

export function readDocument(document: ResumeDocument, pull: Pull, today = new Date()): WebDoc {
  const now = today.getUTCFullYear() + today.getUTCMonth() / 12;
  const doc: WebDoc = {
    ...nameOf(document.name),
    headline: document.headline,
    note: document.note ?? null,
    now: null,
    contact: document.contact,
    order: [],
    opening: null,
    figures: [],
    jobs: null,
    projects: null,
    studies: null,
    skills: null,
    lists: [],
    times: { jobs: [], studies: [] },
  };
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
        const items = section.jobs.map((job): WebJob => ({
          ...job,
          points: [...job.points],
          ...readDates(job.dates, now),
          link: job.link ?? (part === 'projects' ? addressIn(job.company) : null),
          lead: null,
        }));
        const known = doc[part];
        if (known) known.items.push(...items);
        else {
          doc[part] = { title: section.title, items };
          doc.order.push(part);
        }
        break;
      }
      case 'education': {
        const items = section.entries.map((entry) => {
          const { start, end } = readDates(entry.dates, now);
          return {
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
        if (doc.skills) doc.skills.names.push(...section.skills);
        else {
          doc.skills = { title: section.title, names: [...section.skills] };
          doc.order.push('skills');
        }
        break;
      case 'results': {
        const plain: WebList = { title: section.title, isList: true, lines: [] };
        for (const item of section.items) {
          const named = (item as { figure?: string | null }).figure;
          const figure = named && item.text.includes(named) ? named : cutFigure(item.text);
          if (figure && pull === 'top')
            doc.figures.push({ figure, text: item.text, from: item.from });
          else plain.lines.push({ text: item.text, from: item.from });
        }
        if (plain.lines.length > 0) addList(plain);
        break;
      }
      case 'text':
        addList(
          asList(section.title, section.lines, (section as { isList?: boolean }).isList === true),
        );
    }
  }
  const jobs = doc.jobs?.items ?? [];
  doc.now = jobs.find((job) => job.isNow) ?? null;
  if (pull === 'top') pullTop(doc, jobs);
  if (pull === 'each') [...jobs, ...(doc.projects?.items ?? [])].forEach(leadWithBest);
  const timeOf = (label: string, dates: string | null): WebTime[] => {
    const { start, end, isNow } = readDates(dates, now);
    return start === null
      ? []
      : [{ label, start: Math.min(start, now), end: Math.min(end ?? start + 1, now), isNow }];
  };
  doc.times = {
    jobs: jobs.flatMap((job) => timeOf(job.company ?? job.title, job.dates)),
    studies: (doc.studies?.items ?? []).flatMap((item) =>
      timeOf(item.place ?? item.title, item.dates),
    ),
  };
  return doc;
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
  const words = name.split(/\s+/).filter(Boolean);
  const count = letters(name).length;
  const first = letters(words[0] ?? '')[0] ?? '';
  const last = words.length > 1 ? (letters(words[words.length - 1] ?? '')[0] ?? '') : '';
  const longest = Math.max(1, ...words.map((word) => letters(word).length));
  const wide = Math.max(count, longest * 1.7);
  return {
    name,
    words,
    initials: `${first}${last}`.toUpperCase(),
    size: wide <= 13 ? 's' : wide <= 20 ? 'm' : wide <= 30 ? 'l' : 'xl',
    longest,
    isOtherScript: /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(name),
  } as const;
}

function pullTop(doc: WebDoc, jobs: WebJob[]) {
  const taken = new Map<number, Set<number>>();
  for (const { job: at, point } of strongestLines(jobs)) {
    const job = jobs[at] as WebJob;
    const text = job.points[point] as string;
    const own = taken.get(at) ?? new Set<number>();
    const figure = cutFigure(text);
    if (!figure || doc.figures.length >= MAX_RESULTS || own.size + 1 >= job.points.length) continue;
    taken.set(at, own.add(point));
    doc.figures.push({ figure, text, from: job.company ?? job.title });
  }
  for (const [at, own] of taken) {
    const job = jobs[at] as WebJob;
    job.points = job.points.filter((_, point) => !own.has(point));
  }
}

function leadWithBest(job: WebJob) {
  const best = strongestLines([job]).find(({ point }) => cutFigure(job.points[point] as string));
  if (!best) return;
  const text = job.points[best.point] as string;
  job.lead = { figure: cutFigure(text) as string, text, from: null };
  job.points = job.points.filter((_, point) => point !== best.point);
}

/** What a figure says, for a picture of it. Read from the words around it, and null when unsure. */
export type Chart =
  /** "from 31% to 22%" */
  | { kind: 'change'; from: number; to: number; unit: string }
  /** "down by 38%": against the same thing before, set to a hundred. */
  | { kind: 'grew' | 'fell'; by: number }
  /** "99.9% uptime": a part of a whole. */
  | { kind: 'share'; of: number }
  /** "10x", "doubled", "halved" */
  | { kind: 'times'; by: number }
  /** "14,000 merchants": one dot for every so many. */
  | { kind: 'count'; value: number; each: number };

const amountOf = (text: string) => {
  const found = /\d+(?:,\d+)*(?:\.\d+)?/.exec(text)?.[0];
  return found ? Number(found.replaceAll(',', '')) : Number.NaN;
};
const SCALE: [RegExp, number][] = [
  [/lakh crores?/i, 1e12],
  [/\bcr(?:ores?)?\b/i, 1e7],
  [/\blakhs?\b/i, 1e5],
  [/\d\s?(?:m|mn|million)\b/i, 1e6],
  [/\d\s?(?:bn|billion)\b/i, 1e9],
  [/\d\s?k\b/i, 1e3],
];
const scaled = (text: string) =>
  amountOf(text) * (SCALE.find(([unit]) => unit.test(text))?.[1] ?? 1);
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

export function chartOf({ figure, text }: Pick<Figure, 'figure' | 'text'>): Chart | null {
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
    // "to 98%", "kept 99.98% uptime": a level. Anything else might be either, so it is not drawn.
    return value <= 100 &&
      /\b(?:to|at|kept|with|of|achieved|maintained|held|above)\s*(?:over|about|nearly)?\s*$/i.test(
        before,
      )
      ? { kind: 'share', of: value }
      : null;
  }
  // Money is a sum and not a crowd: it stands as a number.
  if (/₹|\$|€|£|\brs|\binr|\busd/i.test(figure)) return null;
  const value = scaled(figure);
  if (!Number.isInteger(value) || value < 3) return null;
  // A round number for each dot, so that there are never more dots than the eye takes in.
  const least = 10 ** Math.max(0, Math.floor(Math.log10(value / 150)));
  const each = [1, 2, 5, 10].map((unit) => unit * least).find((size) => value / size <= 150) ?? 1;
  return { kind: 'count', value, each };
}

/** A number from a text, the same for the same text: for drawings that are a person's own. */
export function seedOf(text: string): number {
  let seed = 2166136261;
  for (const letter of text) seed = Math.imul(seed ^ (letter.codePointAt(0) ?? 0), 16777619);
  return seed >>> 0;
}
/** Numbers from 0 to 1 that follow from a seed. */
export function randomFrom(seed: number): () => number {
  let at = seed;
  return () => {
    at = (at + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(at ^ (at >>> 15), 1 | at);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
