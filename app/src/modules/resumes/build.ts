import type { ConfirmedProfile } from '@/modules/profile';
import {
  safeLink,
  type ContactItem,
  type ResumeDocSection,
  type ResumeDocument,
  type ResumeSettings,
  type ResumeSource,
} from './types';

/**
 * A confirmed profile and a person's choices as one plain document, in one order: what the page on
 * the web and the resume of a pitch are made from. The types a person can choose for their own
 * file are in `layout`. Pure, and safe to import from client components.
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

/** The same person without the jobs and lines they keep off their resume. */
export function withoutHidden(source: ResumeSource, settings: ResumeSettings): ResumeSource {
  const keys = jobKeys(source.experience);
  return {
    ...source,
    experience: source.experience.flatMap((job, at) => {
      const own = keys[at]!;
      if (settings.hiddenJobs.includes(own.key)) return [];
      const highlights = job.highlights.filter(
        (_, index) => !settings.hiddenLines.includes(own.lines[index]!),
      );
      return [{ ...job, highlights }];
    }),
    skills: orderedSkills(source.skills, settings.skillOrder),
  };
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
const ORDER = [
  'summary',
  'experience',
  'projects',
  'achievements',
  'education',
  'skills',
  'certificates',
  'languages',
] as const;

export function buildResume(source: ResumeSource, settings: ResumeSettings): ResumeDocument {
  const keys = jobKeys(source.experience);
  const hiddenJobs = new Set(settings.hiddenJobs);
  const hiddenLines = new Set(settings.hiddenLines);
  const { sections, extras } = settings;
  const jobs: Job[] = source.experience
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
  const parts: Record<(typeof ORDER)[number], ResumeDocSection | null> = {
    summary: summary.length > 0 ? { kind: 'summary', title: 'Summary', paragraphs: summary } : null,
    experience: jobs.length > 0 ? { kind: 'experience', title: 'Experience', jobs } : null,
    education:
      education.length > 0 ? { kind: 'education', title: 'Education', entries: education } : null,
    skills: skills.length > 0 ? { kind: 'skills', title: 'Skills', skills } : null,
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
    sections: ORDER.filter((part) => !(part in sections) || sections[part as keyof typeof sections])
      .map((part) => parts[part])
      .filter((part) => part !== null),
  };
}
