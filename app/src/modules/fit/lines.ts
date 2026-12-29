import { datesOf, educationKey, jobKeys, orderedSkills, shortHash } from '@/modules/resumes/build';
import { safeLink, type ResumeSettings, type ResumeSource } from '@/modules/resumes/types';
import type { FitPlace, PlaceKind } from './types';

/**
 * Everything of a person's own that can prove something, with names that survive a save. What
 * they hid on their resume is not here, so it can neither be a proof nor be shown.
 */

export interface OwnLine {
  id: string;
  text: string;
}
export interface OwnPlace extends Omit<FitPlace, 'lines'> {
  id: string;
  kind: PlaceKind;
  /** Months of paid work. 0 for anything else, and for a job without dates. */
  months: { from: number; to: number } | null;
  lines: OwnLine[];
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const plain = (text: string | null) => (text ? oneLine(text) || null : null);

function monthsOf(entry: ResumeSource['experience'][number], now: Date) {
  if (entry.startYear === null) return null;
  const from = entry.startYear * 12 + (entry.startMonth ?? 1) - 1;
  const to = entry.isCurrent
    ? now.getFullYear() * 12 + now.getMonth()
    : entry.endYear === null
      ? null
      : // A year alone says nothing about the month: the least it can mean is counted.
        entry.endYear * 12 + (entry.endMonth ?? 1) - 1;
  return to === null || to < from ? null : { from, to };
}

export function ownPlaces(
  source: ResumeSource,
  settings: ResumeSettings,
  now = new Date(),
): OwnPlace[] {
  const { sections, extras } = settings;
  const hiddenJobs = new Set(settings.hiddenJobs);
  const hiddenLines = new Set(settings.hiddenLines);
  const keys = jobKeys(source.experience);
  const none = { org: null, dates: null, link: null, months: null };
  const places: OwnPlace[] = [];
  if (sections.experience) {
    source.experience.forEach((entry, index) => {
      const own = keys[index]!;
      if (hiddenJobs.has(own.key)) return;
      places.push({
        ...none,
        id: `j:${own.key}`,
        kind: 'job',
        title: oneLine(entry.title),
        org: plain(entry.company),
        dates: datesOf(entry),
        months: monthsOf(entry, now),
        lines: entry.highlights
          .map((text, at) => ({ id: own.lines[at]!, text: oneLine(text) }))
          .filter(({ id, text }) => text !== '' && !hiddenLines.has(id)),
      });
    });
  }
  const once = unique();
  for (const project of extras.projects) {
    const title = oneLine(project.title);
    if (!title) continue;
    const id = once(`p:${shortHash(title.toLowerCase())}`);
    const href = safeLink(project.link);
    places.push({
      ...none,
      id,
      kind: 'project',
      title,
      dates: plain(project.dates),
      link: href
        ? { href, text: href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') }
        : null,
      lines: linesOf(project.points, id, once),
    });
  }
  if (sections.education) {
    for (const entry of source.education) {
      const what = [entry.degree, entry.fieldOfStudy].filter(Boolean).join(', ');
      const key = educationKey(entry);
      const marks = oneLine(extras.marks.find((item) => item.key === key)?.text ?? '');
      places.push({
        ...none,
        id: once(`e:${key}`),
        kind: 'study',
        title: oneLine(what || entry.institution),
        org: what ? oneLine(entry.institution) : null,
        dates: datesOf(entry),
        lines: marks ? linesOf([marks], `e:${key}`, once) : [],
      });
    }
  }
  const more = [
    ['Certificates', extras.certificates],
    ['Achievements', extras.achievements],
    ['Languages', extras.languages],
  ] as const;
  for (const [title, said] of more) {
    const lines = linesOf(said, `x:${title.toLowerCase()}`, once);
    if (lines.length > 0) {
      places.push({ ...none, id: `x:${title.toLowerCase()}`, kind: 'more', title, lines });
    }
  }
  if (sections.skills && source.skills.length > 0) {
    places.push({
      ...none,
      id: 's',
      kind: 'skills',
      title: 'Skills',
      lines: linesOf(orderedSkills(source.skills, settings.skillOrder), 's', once),
    });
  }
  return places;
}

/** The same words twice are two lines, each with a name of its own. */
function unique() {
  const seen = new Map<string, number>();
  return (id: string) => {
    const count = (seen.get(id) ?? 0) + 1;
    seen.set(id, count);
    return count === 1 ? id : `${id}.${count}`;
  };
}
const linesOf = (texts: readonly string[], place: string, once: (id: string) => string) =>
  texts
    .map(oneLine)
    .filter(Boolean)
    .map((text) => ({ id: once(`${place}:${shortHash(text.toLowerCase())}`), text }));

export interface Found {
  place: OwnPlace;
  at: number;
  /** Null: the whole of the place. */
  line: number | null;
  text: string;
  where: string | null;
}

const joined = (...parts: (string | null)[]) => parts.filter(Boolean).join(', ') || null;

/** What a proof's id stands for, with where and when. Undefined: it is not theirs, or is gone. */
export function finder(places: readonly OwnPlace[]): (id: string) => Found | undefined {
  const all = new Map<string, Found>();
  places.forEach((place, at) => {
    if (place.kind !== 'skills' && place.kind !== 'more') {
      const isWork = place.kind === 'job';
      all.set(place.id, {
        place,
        at,
        line: null,
        text: isWork ? (joined(place.title, place.org) ?? '') : place.title,
        where: isWork ? place.dates : joined(place.org, place.dates),
      });
    }
    const where =
      place.kind === 'skills'
        ? 'Listed as a skill'
        : place.kind === 'more'
          ? place.title
          : joined(place.title, place.org, place.dates);
    place.lines.forEach(({ id, text }, line) => all.set(id, { place, at, line, text, where }));
  });
  return (id) => all.get(id);
}

/** Months of work behind the places that count, with what overlaps counted once. */
export function monthsWorked(places: readonly OwnPlace[]): number {
  const spans = places
    .flatMap(({ months }) => (months ? [months] : []))
    .sort((a, b) => a.from - b.from);
  let total = 0;
  let end = -Infinity;
  for (const { from, to } of spans) {
    total += Math.max(0, to - Math.max(from, end));
    end = Math.max(end, to);
  }
  return total;
}
