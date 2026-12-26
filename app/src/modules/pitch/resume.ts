import { z } from 'zod';
import type { ConfirmedProfile } from '@/modules/profile';
import { resumeLines } from './text';

/**
 * The tailored resume, and the guard that keeps it honest.
 *
 * The AI may only re-order jobs and skills and re-word the summary and highlights. It
 * returns structure, not a document: employer, title, dates and education are rendered
 * here from the confirmed profile, so they cannot be changed. `guardResumeText` then
 * refuses any text (the AI's or the candidate's own edit) that carries an employer, title,
 * date, degree, skill or number the profile does not hold.
 */

export const tailoredResumeSchema = z.object({
  headline: z.string().nullable(),
  summary: z.string().nullable(),
  experience: z.array(
    z.object({ experienceId: z.number().int(), highlights: z.array(z.string()) }),
  ),
  skills: z.array(z.string()),
});
export type TailoredResume = z.infer<typeof tailoredResumeSchema>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SECTIONS = ['Summary', 'Experience', 'Education', 'Skills'] as const;
type Section = (typeof SECTIONS)[number];
const BULLET = '• ';
const MAX_LINE_CHARS = 600;

type Experience = ConfirmedProfile['experience'][number];
type Education = ConfirmedProfile['education'][number];

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

function when(year: number | null, month: number | null): string | null {
  if (year === null) return null;
  return month ? `${MONTHS[month - 1]} ${year}` : String(year);
}

function period(entry: Experience): string | null {
  const start = when(entry.startYear, entry.startMonth);
  const end = entry.isCurrent ? 'now' : when(entry.endYear, entry.endMonth);
  if (start && end) return `${start} to ${end}`;
  return start ?? (end && end !== 'now' ? `until ${end}` : null);
}

function years(entry: Education): string | null {
  if (entry.startYear !== null && entry.endYear !== null) {
    return `${entry.startYear} to ${entry.endYear}`;
  }
  return entry.endYear !== null
    ? String(entry.endYear)
    : entry.startYear !== null
      ? `from ${entry.startYear}`
      : null;
}

const parts = (...values: (string | null)[]) => values.filter((value) => value).join(' · ');

function experienceLine(entry: Experience): string {
  return parts(`${entry.title} — ${entry.company}`, period(entry), entry.location);
}

function educationLine(entry: Education): string {
  const what = [entry.degree, entry.fieldOfStudy].filter(Boolean).join(', ');
  return parts(what ? `${what} — ${entry.institution}` : entry.institution, years(entry));
}

/** Every form the line under the name may take: a headline or job title, with or without place. */
function headlineLines(profile: ConfirmedProfile): Set<string> {
  const allowed = new Set<string>();
  const heads = [profile.headline, ...profile.experience.map((entry) => entry.title)];
  for (const head of heads) {
    if (!head) continue;
    allowed.add(fold(head));
    if (profile.location) allowed.add(fold(parts(head, profile.location)));
  }
  if (profile.location) allowed.add(fold(profile.location));
  return allowed;
}

const NUMBER = /\d+(?:[.,]\d+)*/g;
const numbersIn = (text: string) => (text.match(NUMBER) ?? []).map((n) => n.replace(/,/g, ''));

/** The profile as the plain text claims are checked against. The candidate's name is left out. */
export function profileSourceText(profile: ConfirmedProfile): string {
  const lines: string[] = [];
  if (profile.headline) lines.push(`Headline: ${profile.headline}`);
  if (profile.location) lines.push(`Location: ${profile.location}`);
  if (profile.summary) lines.push(`Summary: ${oneLine(profile.summary)}`);
  for (const entry of profile.experience) {
    lines.push(
      [`${entry.title} at ${entry.company}`, period(entry), entry.location]
        .filter(Boolean)
        .join(', '),
    );
    // Each highlight names its job, so a single line can back "At X, I did Y".
    for (const highlight of entry.highlights) {
      lines.push(`- As ${entry.title} at ${entry.company}: ${oneLine(highlight.text)}`);
    }
  }
  for (const entry of profile.education) {
    lines.push(
      `Education: ${[entry.degree, entry.fieldOfStudy, entry.institution, years(entry)].filter(Boolean).join(', ')}`,
    );
  }
  if (profile.skills.length > 0) {
    lines.push(`Skills: ${profile.skills.map((skill) => skill.name).join(', ')}`);
  }
  return lines.join('\n');
}

function profileNumbers(profile: ConfirmedProfile): Set<string> {
  return new Set(numbersIn(`${profileSourceText(profile)}\n${renderProfileResume(profile)}`));
}

interface ResumeParts {
  headline: string | null;
  summary: string | null;
  experience: { entry: Experience; highlights: string[] }[];
  skills: string[];
}

function render(profile: ConfirmedProfile, resume: ResumeParts): string {
  const out: string[] = [profile.fullName];
  const under = parts(resume.headline, profile.location);
  if (under) out.push(under);
  if (resume.summary) out.push('', 'Summary', oneLine(resume.summary));
  if (resume.experience.length > 0) {
    out.push('', 'Experience');
    for (const { entry, highlights } of resume.experience) {
      out.push(experienceLine(entry));
      for (const highlight of highlights) out.push(`${BULLET}${oneLine(highlight)}`);
    }
  }
  if (profile.education.length > 0) {
    out.push('', 'Education', ...profile.education.map(educationLine));
  }
  if (resume.skills.length > 0) out.push('', 'Skills', resume.skills.join(', '));
  return out.join('\n');
}

/** The confirmed profile laid out as a resume, nothing re-worded. */
export function renderProfileResume(profile: ConfirmedProfile): string {
  return render(profile, {
    headline: profile.headline,
    summary: profile.summary,
    experience: profile.experience.map((entry) => ({
      entry,
      highlights: entry.highlights.map((highlight) => highlight.text),
    })),
    skills: profile.skills.map((skill) => skill.name),
  });
}

/**
 * Turn the AI's structure into resume text. Whatever the profile does not hold is dropped
 * and named in `dropped` (for logs and tests; never shown as fact).
 */
export function buildTailoredResume(
  ai: TailoredResume,
  profile: ConfirmedProfile,
): { text: string; dropped: string[] } {
  const dropped: string[] = [];
  const known = profileNumbers(profile);
  const numbersOk = (text: string) => numbersIn(text).every((n) => known.has(n));
  const usable = (text: string) => {
    const line = oneLine(text);
    return line !== '' && line.length <= MAX_LINE_CHARS && numbersOk(line);
  };

  let headline = profile.headline;
  if (ai.headline && fold(ai.headline) !== fold(profile.headline ?? '')) {
    const title = profile.experience.find((entry) => fold(entry.title) === fold(ai.headline ?? ''));
    if (title) headline = title.title;
    else dropped.push('headline');
  }

  let summary = profile.summary;
  if (ai.summary?.trim()) {
    if (usable(ai.summary)) summary = ai.summary;
    else dropped.push('summary');
  }

  const byId = new Map(profile.experience.map((entry) => [entry.id, entry]));
  const used = new Set<number>();
  const experience: ResumeParts['experience'] = [];
  for (const item of ai.experience) {
    const entry = byId.get(item.experienceId);
    if (!entry || used.has(entry.id)) {
      dropped.push(`experience ${item.experienceId}`);
      continue;
    }
    used.add(entry.id);
    const kept = item.highlights.filter((text) => {
      if (usable(text)) return true;
      dropped.push(`highlight of experience ${entry.id}`);
      return false;
    });
    experience.push({
      entry,
      highlights: kept.length > 0 ? kept : entry.highlights.map((highlight) => highlight.text),
    });
  }
  // A job the AI left out stays on the resume, in the profile's own words: no gaps appear.
  for (const entry of profile.experience) {
    if (used.has(entry.id)) continue;
    experience.push({ entry, highlights: entry.highlights.map((highlight) => highlight.text) });
  }

  const skillByName = new Map(profile.skills.map((skill) => [fold(skill.name), skill.name]));
  const skills: string[] = [];
  for (const name of ai.skills) {
    const real = skillByName.get(fold(name));
    if (!real) dropped.push('skill');
    else if (!skills.includes(real)) skills.push(real);
  }

  return {
    text: render(profile, {
      headline,
      summary,
      experience,
      skills: skills.length > 0 ? skills : profile.skills.map((skill) => skill.name),
    }),
    dropped,
  };
}

interface ParsedLine {
  line: string;
  where: 'name' | 'headline' | 'heading' | Section;
}

function parse(text: string): ParsedLine[] {
  const out: ParsedLine[] = [];
  let section: Section | null = null;
  resumeLines(text).forEach((line, index) => {
    const heading = SECTIONS.find((name) => name === line);
    if (heading) {
      section = heading;
      out.push({ line, where: 'heading' });
    } else if (section) {
      out.push({ line, where: section });
    } else {
      out.push({ line, where: index === 0 ? 'name' : 'headline' });
    }
  });
  return out;
}

const isFreeText = (item: ParsedLine) =>
  item.where === 'Summary' || (item.where === 'Experience' && item.line.startsWith(BULLET));

export interface ResumeProblem {
  line: string;
  reason: string;
}

/**
 * Everything in a resume text that the confirmed profile does not back: a changed name,
 * an employer, title or date line that is not the profile's, a degree, a skill, a number.
 * An empty list means the text only re-orders, re-words or leaves out what the profile holds.
 */
export function guardResumeText(text: string, profile: ConfirmedProfile): ResumeProblem[] {
  const problems: ResumeProblem[] = [];
  const jobs = new Set(profile.experience.map((entry) => fold(experienceLine(entry))));
  const schools = new Set(profile.education.map((entry) => fold(educationLine(entry))));
  const skills = new Set(profile.skills.map((skill) => fold(skill.name)));
  const heads = headlineLines(profile);
  const known = profileNumbers(profile);
  const flag = (line: string, reason: string) => problems.push({ line, reason });

  for (const item of parse(text)) {
    const { line, where } = item;
    if (where === 'heading') continue;
    if (where === 'name') {
      if (fold(line) !== fold(profile.fullName)) {
        flag(
          line,
          'This name is not in your confirmed profile. The first line must be your name as it is there.',
        );
      }
    } else if (where === 'headline') {
      if (!heads.has(fold(line))) {
        flag(
          line,
          'This headline is not in your profile. Use your profile headline or one of your job titles.',
        );
      }
    } else if (where === 'Experience' && !line.startsWith(BULLET)) {
      if (!jobs.has(fold(line))) {
        flag(line, 'This employer, job title or date is not in your confirmed profile.');
      }
    } else if (where === 'Education') {
      if (!schools.has(fold(line))) {
        flag(line, 'This education line is not in your confirmed profile.');
      }
    } else if (where === 'Skills') {
      for (const name of line.split(',')) {
        if (name.trim() !== '' && !skills.has(fold(name))) {
          flag(line, `The skill “${name.trim().slice(0, 80)}” is not in your confirmed profile.`);
        }
      }
    } else if (isFreeText(item)) {
      const extra = numbersIn(line).find((n) => !known.has(n));
      if (extra !== undefined) {
        flag(line, `The number ${extra} is not in your confirmed profile.`);
      }
    }
  }
  return problems;
}

/**
 * The lines of a resume that are free text (summary and highlights) and so need the
 * claims check. Lines rendered from the profile are covered by `guardResumeText`.
 */
export function resumeCheckLines(text: string): string[] {
  return parse(text)
    .filter(isFreeText)
    .map((item) => item.line);
}
