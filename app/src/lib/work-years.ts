/** Years of work from the dates on a confirmed profile. Safe to import anywhere. */
export interface DatedJob {
  startYear: number | null;
  startMonth: number | null;
  endYear: number | null;
  endMonth: number | null;
  isCurrent: boolean;
}

function periodOf(job: DatedJob, thisMonth: number): { from: number; to: number } | null {
  if (job.startYear === null) return null;
  const from = job.startYear * 12 + (job.startMonth ? job.startMonth - 1 : 0);
  // "2017 to 2024" is seven years; "January 2022 to March 2022" is three months.
  const to =
    job.isCurrent || job.endYear === null ? thisMonth + 1 : job.endYear * 12 + (job.endMonth ?? 0);
  return to < from ? null : { from, to: Math.min(to, thisMonth + 1) };
}

/** Full years, with jobs held at the same time counted once. Null when a job has no dates. */
export function yearsWorked(jobs: DatedJob[], now: Date): number | null {
  const thisMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const periods = jobs.map((job) => periodOf(job, thisMonth));
  if (periods.length === 0 || periods.includes(null)) return null;
  let months = 0;
  let reached = -Infinity;
  for (const { from, to } of (periods as { from: number; to: number }[]).sort(
    (a, b) => a.from - b.from,
  )) {
    months += Math.max(0, to - Math.max(from, reached));
    reached = Math.max(reached, to);
  }
  return Math.floor(months / 12);
}

/** Not a "management trainee" or a "graduate engineer trainee": those are full-time jobs. */
const INTERNSHIP =
  /\b(?:intern(?:ship)?|apprentice(?:ship)?|summer (?:analyst|associate|trainee))\b/i;
/** Somebody who finished studying this long ago, with no job since, is new to work. */
const RECENT_YEARS = 2;

/**
 * Whole years of work, for comparing with what a posting asks for. Internships are left out: they
 * are how people start, and postings count what comes after. Null: the profile does not say.
 * 0 is said only of somebody with a job of some months, or who has just studied or interned.
 */
export function experienceYears(
  profile: {
    experience: (DatedJob & { title: string })[];
    education: { endYear: number | null }[];
  },
  now: Date,
): number | null {
  const thisYear = now.getUTCFullYear();
  const thisMonth = thisYear * 12 + now.getUTCMonth();
  const jobs = profile.experience.filter((job) => !INTERNSHIP.test(job.title));
  if (jobs.length === 0) {
    const isNewGraduate = profile.education.some(
      ({ endYear }) => endYear !== null && endYear >= thisYear - RECENT_YEARS,
    );
    const isNewIntern = profile.experience.some(
      (job) => job.isCurrent || (job.endYear !== null && job.endYear >= thisYear - RECENT_YEARS),
    );
    return isNewGraduate || isNewIntern ? 0 : null;
  }
  // A job that ended, nobody knows when, could be of any length.
  if (jobs.some((job) => !job.isCurrent && job.endYear === null)) return null;
  // One that is still to start adds nothing yet.
  const begun = jobs.filter(
    (job) => job.startYear === null || job.startYear * 12 + (job.startMonth ?? 1) - 1 <= thisMonth,
  );
  return begun.length === 0 ? 0 : yearsWorked(begun, now);
}
