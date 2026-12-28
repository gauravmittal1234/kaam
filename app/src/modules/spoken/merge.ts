import { wordsOf } from '@/lib/words';
import type { ProfileInput } from '@/modules/profile';
import type { Confirmed } from './types';

/**
 * Putting confirmed lines into a profile that is already there. It only ever adds: nothing on
 * the profile is changed, moved into another job or removed. Pure; the browser uses the same
 * comparisons to say what is new and what is there already.
 */

type Jobs = NonNullable<ProfileInput['experience']>;
type Job = Jobs[number];

/** Endings that say what kind of company it is, not which one. */
const LEGAL = new Set(['pvt', 'private', 'ltd', 'limited', 'llp', 'inc', 'india', 'the', 'co']);
const nameWords = (name: string) => wordsOf(name).filter((word) => !LEGAL.has(word));

export function isSameCompany(a: string, b: string): boolean {
  const [one, two] = [nameWords(a), nameWords(b)];
  if (one.length === 0 || two.length === 0) return false;
  if (one.join('') === two.join('')) return true;
  const [few, many] = one.length <= two.length ? [one, two] : [two, one];
  return few.every((word, index) => word === many[index]);
}

/** Nearly the same words: said again, or written down once already. */
export function isSameLine(a: string, b: string): boolean {
  const [one, two] = [new Set(wordsOf(a)), new Set(wordsOf(b))];
  if (one.size === 0 || two.size === 0) return false;
  // Two lines that differ in a number say two things.
  const digits = (words: Set<string>) => [...words].filter((word) => /\d/.test(word)).sort();
  if (digits(one).join() !== digits(two).join()) return false;
  const shared = [...one].filter((word) => two.has(word)).length;
  return shared / Math.max(one.size, two.size) >= 0.75;
}

export interface KnownJob {
  id: number;
  company: string;
  title: string;
  lines: string[];
  isCurrent: boolean;
}

/** The job on the profile that was most likely meant, or null: then it is offered as a new one. */
export function matchJob(
  job: { company: string | null; title: string | null; isCurrent: boolean },
  known: KnownJob[],
): KnownJob | null {
  const same = known.filter((it) => job.company !== null && isSameCompany(it.company, job.company));
  if (job.company === null) {
    // "I lead the support team": no company named, and one job they are in now.
    const now = known.filter((it) => it.isCurrent);
    return job.isCurrent && now.length === 1 ? (now[0] ?? null) : null;
  }
  if (job.title === null) return same.length === 1 ? (same[0] ?? null) : null;
  const title = new Set(wordsOf(job.title));
  // Another title at the same company is another job: a promotion is worth its own place.
  return (
    same.find((it) => {
      const words = wordsOf(it.title);
      const shared = words.filter((word) => title.has(word)).length;
      return shared === Math.min(words.length, title.size);
    }) ?? null
  );
}

const startOf = (job: Pick<Job, 'startYear' | 'startMonth'>) =>
  job.startYear ? job.startYear * 12 + (job.startMonth ?? 1) : null;

/** Newest first: before the first job that began earlier, or at the end when we cannot tell. */
function placeFor(job: Job, jobs: Jobs): number {
  if (job.isCurrent) return 0;
  const start = startOf(job);
  if (start === null) return jobs.length;
  const at = jobs.findIndex((other) => {
    const began = startOf(other);
    return !other.isCurrent && began !== null && began < start;
  });
  return at === -1 ? jobs.length : at;
}

/** The profile with what was confirmed added. `profile` refers to its saved rows (`profileToForm`). */
export function addConfirmed(profile: ProfileInput | null, confirmed: Confirmed): ProfileInput {
  const jobs: Jobs = (profile?.experience ?? []).map((job) => ({
    ...job,
    highlights: [...(job.highlights ?? [])],
  }));
  const addLines = (job: Job, lines: string[]) => {
    const there = (job.highlights ??= []);
    for (const text of lines) {
      if (!there.some((line) => line.text.trim() === text)) there.push({ text });
    }
  };
  for (const { into, lines, ...facts } of confirmed.jobs) {
    const existing = into === null ? null : jobs.find((job) => job.ref === `exp-${into}`);
    if (into !== null && !existing) throw new RangeError('That job is not on the profile.');
    if (existing) {
      addLines(existing, lines);
      continue;
    }
    const job: Job = { ...facts, highlights: [] };
    addLines(job, lines);
    jobs.splice(placeFor(job, jobs), 0, job);
  }

  const skills = [...(profile?.skills ?? [])];
  const have = new Set(skills.map((skill) => skill.name.trim().toLowerCase()));
  for (const name of confirmed.skills) {
    if (have.has(name.toLowerCase())) continue;
    have.add(name.toLowerCase());
    skills.push({ name });
  }
  const summary = profile?.summary?.trim() ?? '';
  return {
    fullName: profile?.fullName || confirmed.fullName,
    headline: profile?.headline || confirmed.headline,
    location: profile?.location || confirmed.location,
    summary:
      confirmed.next && !summary.includes(confirmed.next)
        ? [summary, confirmed.next].filter(Boolean).join(' ')
        : summary || null,
    experience: jobs,
    education: [...(profile?.education ?? []), ...confirmed.studies],
    skills,
  };
}
