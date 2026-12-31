import { resumeFromPitch } from '@/modules/resumes/pitch-document';

/**
 * The job somebody holds and the years behind them, as the resume they sent with the application
 * states them. Nothing else about the person is read. A figure is given only when every job on
 * the resume has its dates.
 */
export interface Background {
  /** Null when the resume lists no job with a title and an employer. */
  job: { title: string; company: string; isCurrent: boolean } | null;
  /** Full years worked, with jobs held at the same time counted once. Null when not known. */
  years: number | null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PERIOD = /^(?:([A-Z][a-z]{2}) )?(\d{4}) to (?:(now)|(?:([A-Z][a-z]{2}) )?(\d{4}))$/;

const monthOf = (year: string, month: string | undefined) =>
  Number(year) * 12 + (month ? MONTHS.indexOf(month) : 0);

interface Period {
  from: number;
  /** The month after the last one worked. */
  to: number;
}

/** "Jan 2022 to now" as months. Null for any other form, and for one that cannot be. */
function periodOf(dates: string | null, thisMonth: number): Period | null {
  const found = dates ? PERIOD.exec(dates) : null;
  if (!found?.[2]) return null;
  const [, startMonth, startYear, now, endMonth, endYear] = found;
  const from = monthOf(startYear as string, startMonth);
  // "2017 to 2024" is seven years; "Jan 2022 to Mar 2022" is three months.
  const to = now ? thisMonth + 1 : monthOf(endYear as string, endMonth) + (endMonth ? 1 : 0);
  return to < from || to > thisMonth + 1 ? null : { from, to };
}

function monthsCovered(periods: Period[]): number {
  let months = 0;
  let reached = -Infinity;
  for (const { from, to } of [...periods].sort((a, b) => a.from - b.from)) {
    months += Math.max(0, to - Math.max(from, reached));
    reached = Math.max(reached, to);
  }
  return months;
}

const monthsAt = (now: Date) => now.getUTCFullYear() * 12 + now.getUTCMonth();

const jobsOf = (resumeBody: string, thisMonth: number) =>
  resumeFromPitch(resumeBody)
    .sections.flatMap((section) => (section.kind === 'experience' ? section.jobs : []))
    .map((job) => ({
      ...job,
      isCurrent: job.dates?.endsWith(' to now') ?? false,
      period: periodOf(job.dates, thisMonth),
    }));

function monthsWorked(jobs: ReturnType<typeof jobsOf>): number | null {
  const periods = jobs.map((job) => job.period).filter((period) => period !== null);
  return jobs.length > 0 && periods.length === jobs.length ? monthsCovered(periods) : null;
}

/** Months of work as of a day, and whether they grow with the calendar: what the database keeps. */
export function workedOf(resumeBody: string, now: Date) {
  const jobs = jobsOf(resumeBody, monthsAt(now));
  return {
    workedMonths: monthsWorked(jobs),
    isWorking: jobs.some((job) => job.isCurrent),
    workedReadOn: now.toISOString().slice(0, 10),
  };
}

export function backgroundOf(resumeBody: string, now = new Date()): Background {
  const jobs = jobsOf(resumeBody, monthsAt(now));
  // The candidate may list them in any order: the one held now, else the one that ended last.
  const [latest] = jobs
    .filter((job) => job.company)
    .sort(
      (a, b) =>
        Number(b.isCurrent) - Number(a.isCurrent) ||
        (b.period?.to ?? 0) - (a.period?.to ?? 0) ||
        (b.period?.from ?? 0) - (a.period?.from ?? 0),
    );
  const months = monthsWorked(jobs);
  return {
    job: latest?.company
      ? { title: latest.title, company: latest.company, isCurrent: latest.isCurrent }
      : null,
    years: months === null ? null : Math.floor(months / 12),
  };
}

const jobText = ({ job }: Background) =>
  job ? `${job.isCurrent ? '' : 'Last job: '}${job.title} at ${job.company}` : null;
const yearsText = ({ years }: Background) =>
  years === null ? null : years < 1 ? 'Under 1 year' : `${years} ${years === 1 ? 'year' : 'years'}`;

/** For a list, where the years stand in a place of their own. */
export const backgroundParts = (background: Background) => ({
  job: jobText(background),
  title: background.job?.title ?? null,
  years: yearsText(background),
});

/** The two facts in words, in the order they are scanned. */
export function backgroundText(background: Background): string[] {
  const years = yearsText(background);
  return [jobText(background), years && `${years} of experience`].filter((text) => text !== null);
}
