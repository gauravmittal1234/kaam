import type { ResumeSource } from '../types';
import type { YearMonth } from './types';

/** Months between two jobs before it is worth a word. */
const GAP_MONTHS = 6;

export interface Gap {
  months: number;
  after: string;
  before: string | null;
  start: YearMonth;
  end: YearMonth;
}
const monthOf = (count: number): YearMonth => ({
  year: Math.floor(count / 12),
  month: (count % 12) + 1,
});

/** The longest stretch with no job, in whole months, and the jobs on each side of it. */
export function longestGap(jobs: ResumeSource['experience'], today: Date): Gap | null {
  const now = today.getFullYear() * 12 + today.getMonth();
  const spans = jobs
    .filter((job) => job.startYear !== null && (job.isCurrent || job.endYear !== null))
    .map((job) => ({
      company: job.company,
      // With only a year known, the kinder reading: it began in January and ended in December.
      start: (job.startYear as number) * 12 + (job.startMonth ?? 1) - 1,
      end: job.isCurrent ? now : (job.endYear as number) * 12 + (job.endMonth ?? 12) - 1,
    }))
    .sort((a, b) => a.start - b.start);
  let worst: Gap | null = null;
  let covered = spans[0];
  if (!covered) return null;
  const consider = (until: number, before: string | null) => {
    const last = covered as { company: string; end: number };
    const months = until - last.end - 1;
    if (months >= GAP_MONTHS && months > (worst?.months ?? 0)) {
      worst = {
        months,
        after: last.company,
        before,
        start: monthOf(last.end + 1),
        end: monthOf(until - 1),
      };
    }
  };
  for (const span of spans.slice(1)) {
    consider(span.start, span.company);
    if (span.end > covered.end) covered = span;
  }
  // A job with no end date and not marked as current is not known to be over.
  if (!jobs.some((job) => job.isCurrent || (job.startYear !== null && job.endYear === null))) {
    consider(now, null);
  }
  return worst;
}
