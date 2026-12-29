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
