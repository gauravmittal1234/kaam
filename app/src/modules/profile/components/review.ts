import { indiaClock } from '@/lib/india-time';

/** What the profile screens work out from the lines: what to check, and how long a job was. */

export interface FormState {
  fullName: string;
  headline: string;
  location: string;
  summary?: string;
  experience: {
    uid: string;
    ref: string | null;
    company: string;
    title: string;
    startYear: string;
    endYear: string;
    isCurrent: boolean;
    highlights: { ref: string | null; text: string }[];
  }[];
  education: { uid: string; ref: string | null; institution: string }[];
  skills: { ref: string | null; name: string }[];
}

/** The resume text each item was read from. Null: from the resume, but its place was not found. */
export type Sources = Record<string, string | null>;

export interface Check {
  key: string;
  /** `missing`: the resume did not say. `unsure`: read, but not found in the resume's words. */
  kind: 'missing' | 'unsure';
  text: string;
  /** The id of the control that settles it. */
  target: string;
  /** The job or school to open first, when the control is inside one. */
  entry?: string;
  /** The lines that saying "It is right" settles. */
  refs?: string[];
}

/** The ids of the controls that a check can lead to. */
export const FIELD = {
  name: 'pf-name',
  headline: 'pf-headline',
  location: 'pf-location',
  summary: 'pf-summary',
  addJob: 'pf-add-job',
  addEducation: 'pf-add-education',
  skill: 'pf-skill',
  of: (uid: string, part: 'first' | 'title' | 'start' | 'end') => `pf-${uid}-${part}`,
} as const;

/**
 * What needs the person's eye, what is missing first. `agreed` holds the lines they have
 * said are right; saying so only shortens this list, it changes nothing that is saved.
 */
export function listChecks(
  form: FormState,
  sources: Sources,
  agreed: ReadonlySet<string>,
): Check[] {
  const missing: Check[] = [];
  const unsure: Check[] = [];
  const lacks = (key: string, text: string, target: string, entry?: string) =>
    missing.push({ key, kind: 'missing', text, target, entry });
  const isUnsure = (ref: string | null) =>
    ref !== null && sources[ref] === null && !agreed.has(ref);
  const doubt = (
    key: string,
    text: string,
    target: string,
    from: (string | null)[],
    entry?: string,
  ) => {
    const refs = from.filter((ref) => ref !== null).filter(isUnsure);
    unsure.push({ key, kind: 'unsure', text, target, entry, refs });
  };

  if (!form.fullName.trim()) lacks('name', 'Your name is missing', FIELD.name);
  else if (isUnsure('fullName')) doubt('name', 'Your name', FIELD.name, ['fullName']);
  if (!form.headline.trim()) lacks('headline', 'You have no headline', FIELD.headline);
  else if (isUnsure('headline')) doubt('headline', 'Your headline', FIELD.headline, ['headline']);
  if (!form.location.trim()) lacks('location', 'Your city is missing', FIELD.location);
  else if (isUnsure('location')) doubt('location', 'Your city', FIELD.location, ['location']);

  if (form.summary?.trim() && isUnsure('summary'))
    doubt('summary', 'Your summary', FIELD.summary, ['summary']);

  if (form.experience.length === 0) lacks('jobs', 'No jobs were found', FIELD.addJob);
  form.experience.forEach((job, index) => {
    const name = job.company.trim() || job.title.trim() || `Job ${index + 1}`;
    const first = FIELD.of(job.uid, 'first');
    if (!job.company.trim() || !job.title.trim()) {
      const what = job.company.trim() ? 'job title' : 'company';
      lacks(`${job.uid}-name`, `${name} has no ${what}`, first, job.uid);
    }
    if (!job.startYear) {
      const target = FIELD.of(job.uid, 'start');
      lacks(`${job.uid}-start`, `${name} has no start year`, target, job.uid);
    }
    if (!job.isCurrent && !job.endYear) {
      const target = FIELD.of(job.uid, 'end');
      lacks(`${job.uid}-end`, `${name} has no end year`, target, job.uid);
    }
    const lines =
      job.highlights.filter((line) => isUnsure(line.ref)).length + (isUnsure(job.ref) ? 1 : 0);
    if (lines > 0) {
      const text = `${name}: ${lines === 1 ? 'one line' : `${lines} lines`}`;
      const refs = [job.ref, ...job.highlights.map((line) => line.ref)];
      doubt(`${job.uid}-unsure`, text, first, refs, job.uid);
    }
  });

  if (form.education.length === 0) {
    lacks('education', 'No education was found', FIELD.addEducation);
  }
  for (const school of form.education) {
    if (isUnsure(school.ref)) {
      const first = FIELD.of(school.uid, 'first');
      const text = school.institution || 'Your education';
      doubt(`${school.uid}-unsure`, text, first, [school.ref], school.uid);
    }
  }

  if (form.skills.length === 0) lacks('skills', 'No skills were found', FIELD.skill);
  const skills = form.skills.filter((skill) => isUnsure(skill.ref));
  if (skills.length > 0) {
    const text = `Skills: ${skills.map((skill) => skill.name).join(', ')}`;
    const refs = skills.map((skill) => skill.ref);
    doubt('skills', text, FIELD.skill, refs);
  }

  return [...missing, ...unsure];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const when = (year: number | null, month: number | null): string | null =>
  year === null ? null : month ? `${MONTHS[month - 1]} ${year}` : String(year);

/** "Mar 2022 to now", "2014 to 2018", or null when no dates are known. */
export function period(
  start: string | null,
  end: string | null,
  isCurrent: boolean,
): string | null {
  const finish = isCurrent ? 'now' : end;
  if (start && finish) return `${start} to ${finish}`;
  if (start) return `From ${start}`;
  if (finish) return isCurrent ? 'Current' : `Until ${finish}`;
  return null;
}

/** "3 years 6 months", first and last month counted. Null unless both months are known. */
export function lengthOf(
  entry: {
    startYear: number | null;
    startMonth: number | null;
    endYear: number | null;
    endMonth: number | null;
    isCurrent: boolean;
  },
  now: Date,
): string | null {
  const today = indiaClock(now);
  const endYear = entry.isCurrent ? Number(today.slice(0, 4)) : entry.endYear;
  const endMonth = entry.isCurrent ? Number(today.slice(5, 7)) : entry.endMonth;
  const { startYear, startMonth } = entry;
  if (!startYear || !startMonth || !endYear || !endMonth) return null;
  const total = (endYear - startYear) * 12 + endMonth - startMonth + 1;
  if (total < 1) return null;
  const say = (count: number, word: string) =>
    count === 0 ? null : `${count} ${word}${count === 1 ? '' : 's'}`;
  return [say(Math.floor(total / 12), 'year'), say(total % 12, 'month')].filter(Boolean).join(' ');
}
