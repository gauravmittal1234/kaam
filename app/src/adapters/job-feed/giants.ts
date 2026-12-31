import { createHash } from 'node:crypto';
import { levelOf, roleFamilyOf } from '@/lib/title-kind';
import { readYears } from '@/modules/matching/years';
import { LIMITS } from './shared';

/**
 * For employers with thousands of openings. The same job in several places becomes one, and of
 * what is left a fair spread over kinds of work and places is taken, so that one company cannot
 * fill anybody's list.
 */

/**
 * The most jobs taken from one employer. Measured on 31 Dec 2026 on the two largest feeds: see
 * docs/plans/02-roles-and-matches.md.
 */
export const MOST_PER_EMPLOYER = 600;
/** Of those, at least this share for people with a year of work or less, when there are so many, */
export const FRESHER_SHARE = 0.25;
/** and at least this share for work outside tech. One job may count for both. */
export const NON_TECH_SHARE = 0.4;
/** Older than this, with no sign that it was looked at again, a posting is left out. */
export const OLDEST_DAYS = 60;
/** Two texts with this share of words in common are one job. */
const SAME_TEXT = 0.9;

export interface GiantPosting {
  id: string;
  title: string;
  /** Null: the posting says no more than "India". */
  place: string | null;
  url: string;
  postedAt?: Date | null;
  /** The text, for a source whose list has it. */
  text?: string;
  /** Told apart by this as well as by the title: a team, for a source without texts. */
  team?: string | null;
}

export interface GiantJob extends GiantPosting {
  /** Each place once, with the posting there. */
  places: Map<string, { id: string; url: string }>;
  openings: number;
}

/** The words of a text as numbers in order: small enough to keep for thousands of postings. */
function wordSet(text: string): Uint32Array {
  const seen = new Set<number>();
  for (const word of text.toLowerCase().match(/[\p{L}]{3,}/gu) ?? []) {
    let hash = 2_166_136_261;
    for (let at = 0; at < word.length; at += 1) {
      hash = Math.imul(hash ^ word.charCodeAt(at), 16_777_619);
    }
    seen.add(hash >>> 0);
  }
  return Uint32Array.from(seen).sort();
}

function isClose(a: Uint32Array, b: Uint32Array): boolean {
  const [few, many] = a.length < b.length ? [a, b] : [b, a];
  if (many.length === 0) return true;
  if (few.length < SAME_TEXT * many.length) return false;
  let shared = 0;
  for (let i = 0, j = 0; i < few.length && j < many.length;) {
    const [x, y] = [few[i] as number, many[j] as number];
    if (x === y) shared += 1;
    if (x <= y) i += 1;
    if (y <= x) j += 1;
  }
  return shared >= SAME_TEXT * (few.length + many.length - shared);
}

const later = (a: Date | null | undefined, b: Date | null | undefined) =>
  !a || !b ? (a ?? b ?? null) : a > b ? a : b;

export class Grouper {
  private readonly byTitle = new Map<string, { job: GiantJob; words: Uint32Array | null }[]>();

  /** `known`: postings Rolish has. A job keeps the one it has, and with it its address here. */
  constructor(private readonly known: ReadonlyMap<string, unknown> = new Map()) {}

  add(posting: GiantPosting): void {
    const key = [posting.title, posting.team ?? ''].join('\n').toLowerCase().replace(/\s+/g, ' ');
    const words = posting.text === undefined ? null : wordSet(posting.text);
    const sameTitle = this.byTitle.get(key) ?? [];
    this.byTitle.set(key, sameTitle);
    const group = sameTitle.find((each) =>
      words && each.words ? isClose(words, each.words) : !words && !each.words,
    );
    if (!group) {
      sameTitle.push({
        words,
        job: { ...posting, places: placesOf(posting), openings: 1 },
      });
      return;
    }
    const { job } = group;
    job.openings += 1;
    job.postedAt = later(job.postedAt, posting.postedAt);
    for (const [name, each] of placesOf(posting)) {
      const held = job.places.get(name);
      if (!held || this.isFirst(each.id, held.id)) job.places.set(name, each);
    }
    if (this.isFirst(posting.id, job.id)) {
      Object.assign(job, {
        id: posting.id,
        title: posting.title,
        url: posting.url,
        place: posting.place,
        text: posting.text,
      });
    }
  }

  /** The one Rolish has, then the oldest: the choice does not change from day to day. */
  private isFirst(id: string, than: string): boolean {
    const isKnown = this.known.has(id);
    if (isKnown !== this.known.has(than)) return isKnown;
    return id.length === than.length ? id < than : id.length < than.length;
  }

  jobs(): GiantJob[] {
    return [...this.byTitle.values()].flatMap((groups) => groups.map((group) => group.job));
  }
}

const placesOf = (posting: GiantPosting) =>
  new Map(posting.place ? [[posting.place, { id: posting.id, url: posting.url }]] : []);

const TECH = new Set(['engineering', 'data', 'design', 'product']);
/** A kind of work we know, and not one of tech. */
export const isOutsideTech = (job: Pick<GiantPosting, 'title'>): boolean => {
  const family = roleFamilyOf(job.title);
  return family !== null && !TECH.has(family);
};

const FOR_FRESHERS =
  /\b(freshers?|trainee|intern|internship|apprentice(?:ship)?|graduate|campus|entry[- ]level|junior|jr)\b/i;
/** Open to somebody with a year of work or less: the years it asks for, or else its title. */
export function isForNewcomers({ title, text }: Pick<GiantPosting, 'title' | 'text'>): boolean {
  const asks = readYears({ title, descriptionText: text ?? '' });
  // "Senior Manager" with "a year of Excel" is not for them.
  if (levelOf(title) > 2) return false;
  return asks ? asks.min <= 1 : FOR_FRESHERS.test(title) && levelOf(title) <= 1;
}

/**
 * At most `most` jobs. First the shares kept for newcomers and for work outside tech, then the
 * rest. Kinds of work take turns, within a kind its places take turns, and within
 * a place the levels do. What Rolish has already comes first, so that a list does not change for
 * nothing.
 */
export function fairShare(
  jobs: GiantJob[],
  most = MOST_PER_EMPLOYER,
  known: ReadonlyMap<string, unknown> = new Map(),
): GiantJob[] {
  if (jobs.length <= most) return jobs;
  const ordered = [...jobs].sort(
    (a, b) =>
      Number(known.has(b.id)) - Number(known.has(a.id)) ||
      (b.postedAt?.getTime() ?? 0) - (a.postedAt?.getTime() ?? 0) ||
      b.places.size - a.places.size ||
      (a.id < b.id ? -1 : 1),
  );
  const keys = [
    (job: GiantJob) => roleFamilyOf(job.title) ?? '',
    (job: GiantJob) => [...job.places.keys()][0] ?? '',
    (job: GiantJob) => String(levelOf(job.title)),
  ];
  const inTurns = (list: GiantJob[], depth: number): GiantJob[] => {
    const keyOf = keys[depth];
    if (!keyOf) return list;
    const heaps = new Map<string, GiantJob[]>();
    for (const job of list) {
      const key = keyOf(job);
      const heap = heaps.get(key);
      if (heap) heap.push(job);
      else heaps.set(key, [job]);
    }
    const turns = [...heaps.values()].map((heap) => inTurns(heap, depth + 1));
    const longest = Math.max(...turns.map((heap) => heap.length));
    const out: GiantJob[] = [];
    for (let at = 0; at < longest; at += 1) {
      for (const heap of turns) if (heap[at]) out.push(heap[at] as GiantJob);
    }
    return out;
  };
  const taken = new Set([
    ...inTurns(ordered.filter(isForNewcomers), 0).slice(0, Math.floor(most * FRESHER_SHARE)),
    ...inTurns(ordered.filter(isOutsideTech), 0).slice(0, Math.floor(most * NON_TECH_SHARE)),
  ]);
  for (const job of inTurns(ordered, 0)) {
    if (taken.size >= most) break;
    taken.add(job);
  }
  return [...taken];
}

/** "NAVI MUMBAI" is "Navi Mumbai". A name written normally stays as it is. */
export const unshouted = (town: string): string =>
  town === town.toUpperCase()
    ? town.toLowerCase().replace(/(?<![\p{L}])\p{L}/gu, (letter) => letter.toUpperCase())
    : town;

/** The places of a job as a role has them: no more than it can hold. */
export function placeList(
  job: GiantJob,
  nowhere: string,
): { locations: string[]; placeLinks?: Record<string, string> } {
  const places = [...job.places].sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, LIMITS.locations);
  if (places.length === 0) return { locations: [nowhere] };
  const links = places.filter(([, { url }]) => url !== job.url);
  return {
    locations: places.map(([name]) => name),
    ...(links.length > 0
      ? { placeLinks: Object.fromEntries(links.map(([name, { url }]) => [name, url])) }
      : {}),
  };
}

/** Changes when the job, its text or where it is changes. */
export const jobHash = (rules: number, job: GiantJob, text: string | null): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        rules,
        job.title,
        job.team ?? null,
        text,
        [...job.places].map(([name, { id }]) => [name, id]).sort(),
      ]),
    )
    .digest('hex');
