import type { ConfirmedProfile } from '@/modules/profile';
import { figureOf, strongestLines } from './figures';
import { groupSkills } from './skill-groups';
import { TEMPLATE, type ResumePart } from './templates';
import {
  safeLink,
  type ContactItem,
  type ResumeDocSection,
  type ResumeDocument,
  type ResumeFormat,
  type ResumeSettings,
  type ResumeSource,
} from './types';

/**
 * The one place a confirmed profile and a person's choices become a resume. Every format, on
 * screen and in a file, is drawn from what this returns. Pure, and safe to import from client
 * components: the preview runs it on every change.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const textOrNull = (text: string | null) => (text ? oneLine(text) || null : null);

/** Only what a resume may hold leaves the profile. Quotes, ids and everything else stay behind. */
export function toResumeSource(profile: ConfirmedProfile): ResumeSource {
  return {
    fullName: profile.fullName,
    headline: profile.headline,
    location: profile.location,
    summary: profile.summary,
    experience: profile.experience.map((entry) => ({
      company: entry.company,
      title: entry.title,
      location: entry.location,
      startYear: entry.startYear,
      startMonth: entry.startMonth,
      endYear: entry.endYear,
      endMonth: entry.endMonth,
      isCurrent: entry.isCurrent,
      highlights: entry.highlights.map((highlight) => highlight.text),
    })),
    education: profile.education.map((entry) => ({
      institution: entry.institution,
      degree: entry.degree,
      fieldOfStudy: entry.fieldOfStudy,
      startYear: entry.startYear,
      endYear: entry.endYear,
    })),
    skills: profile.skills.map((skill) => skill.name),
  };
}

/** A short, steady number for a text (cyrb53). For telling one's own lines apart, not a secret. */
export function shortHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ char, 2654435761);
    h2 = Math.imul(h2 ^ char, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export interface JobKeys {
  key: string;
  lines: string[];
}

/**
 * Names for a profile's jobs and lines that survive a save. The rows get new numbers every time
 * the profile is saved, so a job is known by its employer and start, and a line by its words:
 * a reworded line is a new line and is shown until it is hidden again.
 */
export function jobKeys(experience: ResumeSource['experience']): JobKeys[] {
  const seen = new Map<string, number>();
  const once = (key: string) => {
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return count === 1 ? key : `${key}.${count}`;
  };
  return experience.map((entry) => {
    const key = once(
      shortHash(`${oneLine(entry.company).toLowerCase()}|${entry.startYear}|${entry.startMonth}`),
    );
    return {
      key,
      lines: entry.highlights.map((text) =>
        once(`${key}:${shortHash(oneLine(text).toLowerCase())}`),
      ),
    };
  });
}

const when = (year: number | null, month: number | null) =>
  year === null ? null : month ? `${MONTHS[month - 1]} ${year}` : String(year);

export function datesOf(entry: {
  startYear: number | null;
  startMonth?: number | null;
  endYear: number | null;
  endMonth?: number | null;
  isCurrent?: boolean;
}): string | null {
  const start = when(entry.startYear, entry.startMonth ?? null);
  const end = entry.isCurrent ? 'present' : when(entry.endYear, entry.endMonth ?? null);
  if (start && end) return start === end ? start : `${start} to ${end}`;
  if (start) return start;
  return entry.isCurrent ? 'Present' : end;
}

/** The skills in the person's order; any they have not placed follow in profile order. */
export function orderedSkills(skills: string[], order: string[]): string[] {
  const place = new Map(order.map((name, index) => [name.toLowerCase(), index]));
  return skills
    .map((name, index) => ({ name, index, at: place.get(name.toLowerCase()) ?? Infinity }))
    .sort((a, b) => (a.at === b.at ? a.index - b.index : a.at - b.at))
    .map((skill) => skill.name);
}

const linkText = (href: string) => href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

export function contactItems(
  contact: ResumeSettings['contact'],
  location: string | null,
): ContactItem[] {
  const items: ContactItem[] = [];
  const city = oneLine(contact.city ?? location ?? '');
  const phone = oneLine(contact.phone);
  if (city) items.push({ kind: 'city', text: city, href: null });
  if (contact.email) {
    items.push({ kind: 'email', text: contact.email, href: `mailto:${contact.email}` });
  }
  if (phone)
    items.push({ kind: 'phone', text: phone, href: `tel:${phone.replace(/[^\d+]/g, '')}` });
  for (const link of contact.links) {
    const href = safeLink(link);
    if (!href) continue;
    items.push({
      kind: 'link',
      text: linkText(href),
      href,
    });
  }
  return items;
}

/** Education by its own words, so that marks stay with it when the profile is saved again. */
export const educationKey = (entry: { institution: string; degree: string | null }): string =>
  shortHash(oneLine(`${entry.institution}|${entry.degree ?? ''}`).toLowerCase());

const filled = (lines: string[]) => lines.map(oneLine).filter((text) => text !== '');

function projectOf(project: ResumeSettings['extras']['projects'][number]): Job {
  const href = safeLink(project.link);
  return {
    title: oneLine(project.title),
    company: null,
    location: null,
    dates: textOrNull(project.dates),
    points: filled(project.points),
    ...(href ? { link: { text: linkText(href), href } } : {}),
  };
}

interface Job {
  title: string;
  company: string | null;
  location: string | null;
  dates: string | null;
  points: string[];
  link?: { text: string; href: string };
}
interface Line {
  text: string;
  from: string;
}

/** The lines at these places on their own, and the jobs without them: a line is said once. */
function takeLines(
  jobs: Job[],
  places: { job: number; point: number }[],
): { lines: Line[]; rest: Job[] } {
  const taken = new Set(places.map(({ job, point }) => `${job}-${point}`));
  return {
    lines: places.map(({ job, point }) => {
      const from = jobs[job] as Job;
      return { text: from.points[point] as string, from: from.company ?? from.title };
    }),
    rest: jobs.map((job, index) => ({
      ...job,
      points: job.points.filter((_, point) => !taken.has(`${index}-${point}`)),
    })),
  };
}

const MAX_PROOF_SKILLS = 4;
const MAX_PROOF_LINES = 3;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The person's first skills whose own name is in a line of their work, each with those lines. */
function provenSkills(
  jobs: Job[],
  skills: string[],
): { name: string; places: { job: number; point: number }[] }[] {
  const taken = new Set<string>();
  const proven: { name: string; places: { job: number; point: number }[] }[] = [];
  for (const name of skills) {
    if (proven.length === MAX_PROOF_SKILLS) break;
    const named = new RegExp(`(?<![\\p{L}\\d])${escaped(name)}(?![\\p{L}\\d])`, 'iu');
    const places = jobs
      .flatMap((job, index) => job.points.map((text, point) => ({ text, job: index, point })))
      .filter(({ text, job, point }) => named.test(text) && !taken.has(`${job}-${point}`))
      .slice(0, MAX_PROOF_LINES)
      .map(({ job, point }) => ({ job, point }));
    if (places.length === 0) continue;
    places.forEach(({ job, point }) => taken.add(`${job}-${point}`));
    proven.push({ name, places });
  }
  return proven;
}

/**
 * `format` decides what comes first. Where a template puts lines of work at the top, as results or
 * as proof of a skill, they are not said again under their job.
 */
export function buildResume(
  source: ResumeSource,
  settings: ResumeSettings,
  format: ResumeFormat = settings.format,
): ResumeDocument {
  const template = TEMPLATE[format];
  const keys = jobKeys(source.experience);
  const hiddenJobs = new Set(settings.hiddenJobs);
  const hiddenLines = new Set(settings.hiddenLines);
  const { sections, extras } = settings;
  let jobs: Job[] = source.experience
    .map((entry, index) => ({ entry, keys: keys[index] as JobKeys }))
    .filter((item) => !hiddenJobs.has(item.keys.key))
    .map(({ entry, keys: own }) => ({
      title: oneLine(entry.title),
      company: textOrNull(entry.company),
      location: textOrNull(entry.location),
      dates: datesOf(entry),
      points: entry.highlights
        .filter((_, index) => !hiddenLines.has(own.lines[index] as string))
        .map(oneLine)
        .filter((text) => text !== ''),
    }));
  const skills = orderedSkills(source.skills.map(oneLine), settings.skillOrder);

  let results: (Line & { figure?: string })[] = [];
  if (template.order.includes('results') && sections.experience) {
    let places = strongestLines(jobs);
    if (template.tiles !== undefined) {
      const withFigure = places.filter(
        ({ job, point }) => figureOf((jobs[job] as Job).points[point] as string) !== null,
      );
      // One large figure alone looks like a mistake: then the lines are listed instead.
      places = withFigure.length > 1 ? withFigure.slice(0, template.tiles) : places;
    }
    const { lines, rest } = takeLines(jobs, places);
    const areTiles =
      template.tiles !== undefined &&
      lines.length > 1 &&
      lines.every(({ text }) => figureOf(text) !== null);
    results = lines.map((item) =>
      areTiles ? { ...item, figure: figureOf(item.text) as string } : item,
    );
    jobs = rest;
  }

  let proof: { name: string; points: Line[] }[] = [];
  if (template.order.includes('proof') && sections.experience && sections.skills) {
    const proven = provenSkills(jobs, skills);
    // For one skill it would be a heading over a line, so the lines stay under their jobs.
    if (proven.length > 1) {
      const { rest } = takeLines(
        jobs,
        proven.flatMap((skill) => skill.places),
      );
      proof = proven.map(({ name, places }) => ({ name, points: takeLines(jobs, places).lines }));
      jobs = rest;
    }
  }

  const summary = (source.summary ?? '')
    .split(/\r?\n+/)
    .map(oneLine)
    .filter((text) => text !== '');
  const education = source.education.map((entry) => {
    const what = [entry.degree, entry.fieldOfStudy].filter(Boolean).join(', ');
    const key = educationKey(entry);
    const marks = oneLine(extras.marks.find((item) => item.key === key)?.text ?? '');
    return {
      title: oneLine(what || entry.institution),
      place: what ? oneLine(entry.institution) : null,
      dates: datesOf(entry),
      ...(marks ? { marks } : {}),
    };
  });
  const projects = extras.projects.map(projectOf).filter((project) => project.title !== '');
  const listOf = (title: string, lines: string[]): ResumeDocSection | null =>
    lines.length > 0 ? { kind: 'text', title, lines, isList: true } : null;
  // "English, fluent; Hindi, native": the comma is theirs, so it cannot also part the lines.
  const spoken = filled(extras.languages);
  const languages = spoken.join(spoken.some((line) => line.includes(',')) ? '; ' : ', ');
  const groups = template.groupsSkills ? groupSkills(skills) : null;
  const parts: Record<ResumePart, ResumeDocSection | null> = {
    results: results.length > 0 ? { kind: 'results', title: 'Key results', items: results } : null,
    proof: proof.length > 0 ? { kind: 'proof', title: 'What I do well', skills: proof } : null,
    summary: summary.length > 0 ? { kind: 'summary', title: 'Summary', paragraphs: summary } : null,
    experience: jobs.length > 0 ? { kind: 'experience', title: 'Experience', jobs } : null,
    education:
      education.length > 0 ? { kind: 'education', title: 'Education', entries: education } : null,
    skills:
      skills.length > 0
        ? { kind: 'skills', title: 'Skills', skills, ...(groups ? { groups } : {}) }
        : null,
    // Shaped as jobs are, so that every template and file draws them the same way.
    projects:
      projects.length > 0 ? { kind: 'experience', title: 'Projects', jobs: projects } : null,
    achievements: listOf('Achievements', filled(extras.achievements)),
    certificates: listOf('Certificates', filled(extras.certificates)),
    languages: languages ? { kind: 'text', title: 'Languages', lines: [languages] } : null,
  };
  return {
    name: oneLine(source.fullName),
    headline: textOrNull(source.headline),
    contact: contactItems(settings.contact, source.location),
    sections: template.order
      .filter((part) => !(part in sections) || sections[part as keyof typeof sections])
      .map((part) => parts[part])
      .filter((part) => part !== null),
  };
}
