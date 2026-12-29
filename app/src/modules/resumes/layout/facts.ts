import {
  contactItems,
  datesOf,
  educationKey,
  jobKeys,
  orderedSkills,
  type JobKeys,
} from '../build';
import { figureOf, figureStrength } from '../figures';
import { groupSkills, type SkillGroup } from '../skill-groups';
import type { AimJob } from '../review/types';
import { safeLink, type ContactItem, type ResumeSettings, type ResumeSource } from '../types';

/**
 * Everything a template may draw: the confirmed profile and what was typed beside it, with what was
 * left out already gone. Nothing here is worked out that the person did not say.
 */
export interface FactJob {
  title: string;
  company: string | null;
  location: string | null;
  dates: string | null;
  /** Months since year 0, for order and for drawing time. */
  start: number | null;
  end: number | null;
  isCurrent: boolean;
  points: string[];
}
export interface FactStudy {
  title: string;
  place: string | null;
  dates: string | null;
  start: number | null;
  end: number | null;
  marks: string | null;
}
export interface FactProject {
  title: string;
  dates: string | null;
  points: string[];
  link: { text: string; href: string } | null;
}
/** A line of work with where it was done. */
export interface FactLine {
  text: string;
  from: string;
  job: number;
  point: number;
  figure: string | null;
  strength: number;
}
export interface Month {
  year: number;
  month: number;
}
export interface Facts {
  name: string;
  headline: string | null;
  contact: ContactItem[];
  summary: string[];
  jobs: FactJob[];
  studies: FactStudy[];
  skills: string[];
  skillGroups: SkillGroup[] | null;
  projects: FactProject[];
  achievements: string[];
  certificates: string[];
  languages: string[];
  special: ResumeSettings['special'];
  aim: AimJob | null;
  /** The month "now" is, in months since year 0. */
  now: number;
  hasPhoto: boolean;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const orNull = (text: string | null | undefined) => (text ? oneLine(text) || null : null);
const filled = (lines: string[]) => lines.map(oneLine).filter((text) => text !== '');
const months = (year: number | null, month: number | null | undefined, fallback: number) =>
  year === null ? null : year * 12 + (month ?? fallback) - 1;
const linkText = (href: string) => href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

export interface FactOptions {
  aim?: AimJob | null;
  now: Month;
  hasPhoto?: boolean;
}

export function factsOf(
  source: ResumeSource,
  settings: ResumeSettings,
  { aim = null, now, hasPhoto = false }: FactOptions,
): Facts {
  const { sections, extras } = settings;
  const keys = jobKeys(source.experience);
  const hiddenJobs = new Set(settings.hiddenJobs);
  const hiddenLines = new Set(settings.hiddenLines);
  const thisMonth = now.year * 12 + now.month - 1;
  const skills = sections.skills
    ? orderedSkills(source.skills.map(oneLine), settings.skillOrder)
    : [];
  const special = settings.special;
  return {
    name: oneLine(source.fullName),
    headline: orNull(source.headline),
    contact: contactItems(settings.contact, source.location),
    summary: sections.summary
      ? (source.summary ?? '')
          .split(/\r?\n+/)
          .map(oneLine)
          .filter(Boolean)
      : [],
    jobs: !sections.experience
      ? []
      : source.experience
          .map((entry, index) => ({ entry, own: keys[index] as JobKeys }))
          .filter(({ own }) => !hiddenJobs.has(own.key))
          .map(({ entry, own }) => ({
            title: oneLine(entry.title),
            company: orNull(entry.company),
            location: orNull(entry.location),
            dates: datesOf(entry),
            start: months(entry.startYear, entry.startMonth, 1),
            end: entry.isCurrent ? thisMonth : months(entry.endYear, entry.endMonth, 12),
            isCurrent: entry.isCurrent,
            points: filled(
              entry.highlights.filter((_, index) => !hiddenLines.has(own.lines[index] as string)),
            ),
          })),
    studies: !sections.education
      ? []
      : source.education.map((entry) => {
          const what = [entry.degree, entry.fieldOfStudy].filter(Boolean).join(', ');
          const key = educationKey(entry);
          return {
            title: oneLine(what || entry.institution),
            place: what ? oneLine(entry.institution) : null,
            dates: datesOf(entry),
            start: months(entry.startYear, null, 7),
            end: months(entry.endYear, null, 6),
            marks: orNull(extras.marks.find((item) => item.key === key)?.text),
          };
        }),
    skills,
    skillGroups: groupSkills(skills),
    projects: extras.projects
      .filter((project) => oneLine(project.title) !== '')
      .map((project) => {
        const href = safeLink(project.link);
        return {
          title: oneLine(project.title),
          dates: orNull(project.dates),
          points: filled(project.points),
          link: href ? { text: linkText(href), href } : null,
        };
      }),
    achievements: filled(extras.achievements),
    certificates: filled(extras.certificates),
    languages: filled(extras.languages),
    special: {
      ...special,
      responsibilities: filled(special.responsibilities),
      publications: filled(special.publications),
      teaching: filled(special.teaching),
      clients: filled(special.clients),
      schooling: special.schooling.filter((row) => row.exam.trim() !== ''),
      licences: special.licences.filter((row) => row.name.trim() !== ''),
      service: special.service.filter((row) => row.was.trim() && row.means.trim()),
      stories: special.stories.filter(
        (story) => story.title.trim() && (story.action.trim() || story.result.trim()),
      ),
      targets: special.targets.filter((row) => row.period.trim() && row.got.trim()),
    },
    aim,
    now: thisMonth,
    hasPhoto,
  };
}

export const linesOf = (jobs: FactJob[]): FactLine[] =>
  jobs.flatMap((job, at) =>
    job.points.map((text, point) => ({
      text,
      from: job.company ?? job.title,
      job: at,
      point,
      figure: figureOf(text),
      strength: figureStrength(text),
    })),
  );

/** The jobs without these lines: a line is said once. */
export function without(jobs: FactJob[], taken: FactLine[]): FactJob[] {
  const gone = new Set(taken.map((line) => `${line.job}-${line.point}`));
  return jobs.map((job, at) => ({
    ...job,
    points: job.points.filter((_, point) => !gone.has(`${at}-${point}`)),
  }));
}

/** The strongest lines, best first: money and shares before counts. At most two from one job. */
export function strongest(jobs: FactJob[], most: number, needsFigure = false): FactLine[] {
  const perJob = new Map<number, number>();
  const said = new Set<string>();
  return linesOf(jobs)
    .filter((line) => !said.has(line.text) && said.add(line.text))
    .filter((line) => (needsFigure ? line.figure !== null : line.strength > 0))
    .sort((a, b) => b.strength - a.strength || a.job - b.job || a.point - b.point)
    .filter((line) => {
      const taken = perJob.get(line.job) ?? 0;
      perJob.set(line.job, taken + 1);
      return taken < 2;
    })
    .slice(0, most);
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const names = (text: string, skill: string) =>
  new RegExp(`(?<![\\p{L}\\d])${escaped(skill)}(?![\\p{L}\\d])`, 'iu').test(text);

/** Each of these skills with up to so many lines of work that name it. No line is used twice. */
export function proofOf(
  jobs: FactJob[],
  skills: string[],
  { most, each }: { most: number; each: number },
  speaks: (text: string, skill: string) => boolean = names,
): { skill: string; lines: FactLine[] }[] {
  const taken = new Set<string>();
  const found: { skill: string; lines: FactLine[] }[] = [];
  for (const skill of skills) {
    if (found.length === most) break;
    const lines = linesOf(jobs)
      .filter((line) => speaks(line.text, skill) && !taken.has(`${line.job}-${line.point}`))
      .slice(0, each);
    if (lines.length === 0) continue;
    lines.forEach((line) => taken.add(`${line.job}-${line.point}`));
    found.push({ skill, lines });
  }
  return found;
}
