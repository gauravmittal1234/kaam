import { indiaClock } from '@/lib/india-time';

/** What the profile screens work out from the lines: what is missing, and how long a job was. */

export interface FormState {
  fullName: string;
  headline: string;
  location: string;
  experience: {
    uid: string;
    company: string;
    title: string;
    startYear: string;
    endYear: string;
    isCurrent: boolean;
  }[];
  education: { uid: string }[];
  skills: { name: string }[];
}

/** The resume text each item was read from. Null: from the resume, but its place was not found. */
export type Sources = Record<string, string | null>;

/** Something the resume did not say. Worth adding, never in the way. */
export interface Missing {
  key: string;
  text: string;
  /** The id of the control that settles it. */
  target: string;
  /** The job or school to open first, when the control is inside one. */
  entry?: string;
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

/** What the resume did not say. */
export function listMissing(form: FormState): Missing[] {
  const missing: Missing[] = [];
  const lacks = (key: string, text: string, target: string, entry?: string) =>
    missing.push({ key, text, target, ...(entry ? { entry } : {}) });

  if (!form.fullName.trim()) lacks('name', 'Your name is missing', FIELD.name);
  if (!form.headline.trim()) lacks('headline', 'You have no headline', FIELD.headline);
  if (!form.location.trim()) lacks('location', 'Your city is missing', FIELD.location);

  if (form.experience.length === 0) lacks('jobs', 'No jobs were found', FIELD.addJob);
  form.experience.forEach((job, index) => {
    const name = job.company.trim() || job.title.trim() || `Job ${index + 1}`;
    if (!job.company.trim() || !job.title.trim()) {
      const what = job.company.trim() ? 'job title' : 'company';
      lacks(`${job.uid}-name`, `${name} has no ${what}`, FIELD.of(job.uid, 'first'), job.uid);
    }
    if (!job.startYear)
      lacks(`${job.uid}-start`, `${name} has no start year`, FIELD.of(job.uid, 'start'), job.uid);
    if (!job.isCurrent && !job.endYear)
      lacks(`${job.uid}-end`, `${name} has no end year`, FIELD.of(job.uid, 'end'), job.uid);
  });

  if (form.education.length === 0) lacks('education', 'No education was found', FIELD.addEducation);
  if (form.skills.length === 0) lacks('skills', 'No skills were found', FIELD.skill);
  return missing;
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
