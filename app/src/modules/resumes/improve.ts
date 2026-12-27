import { buildResume, jobKeys } from './build';
import { estimatePages } from './estimate';
import { hasFigure } from './figures';
import type { ResumeSettings, ResumeSource } from './types';

/**
 * What would make this resume stronger, by plain rules anyone can check. It names the place and
 * links to where it is fixed. There is no score: a number would claim to know more than it does.
 */

export interface Improvement {
  id: string;
  title: string;
  detail: string;
  /** Where it is fixed: a page, or a part of this screen. */
  href: string;
  action: string;
}

const EDIT = '/profile/edit';
const MAX_ITEMS = 6;
/** Months between two jobs before it is worth a word. */
const GAP_MONTHS = 6;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const listed = (names: string[]) =>
  names.length <= 2 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names.length - 2} more`;

/** The longest stretch with no job, in whole months, and the jobs on each side of it. */
export function longestGap(
  jobs: ResumeSource['experience'],
  today: Date,
): { months: number; after: string; before: string | null } | null {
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
  let worst: { months: number; after: string; before: string | null } | null = null;
  let covered = spans[0];
  if (!covered) return null;
  const consider = (months: number, before: string | null) => {
    if (months >= GAP_MONTHS && months > (worst?.months ?? 0)) {
      worst = { months, after: (covered as { company: string }).company, before };
    }
  };
  for (const span of spans.slice(1)) {
    consider(span.start - covered.end - 1, span.company);
    if (span.end > covered.end) covered = span;
  }
  // A job with no end date and not marked as current is not known to be over.
  if (!jobs.some((job) => job.isCurrent || (job.startYear !== null && job.endYear === null))) {
    consider(now - covered.end - 1, null);
  }
  return worst;
}

/** Letters the fonts in the PDF do not hold: Latin, Greek, Cyrillic and Devanagari are there. */
const NOT_IN_PDF =
  /[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Devanagari}\p{Script=Common}\p{Script=Inherited}]/u;

export function listImprovements(
  source: ResumeSource,
  settings: ResumeSettings,
  today: Date = new Date(),
): Improvement[] {
  const keys = jobKeys(source.experience);
  const jobs = source.experience.filter(
    (_, index) => !settings.hiddenJobs.includes(keys[index]?.key ?? ''),
  );
  const list: Improvement[] = [];
  const add = (item: Improvement) => list.push(item);

  if (!settings.contact.email && !settings.contact.phone) {
    add({
      id: 'contact',
      title: 'Add an email or phone number',
      detail: 'Nobody can reach you from this resume yet.',
      href: '#contact',
      action: 'Add it',
    });
  }
  if (!source.summary?.trim()) {
    add({
      id: 'summary',
      title: 'Write a short summary',
      detail: 'Two or three lines on what you do and what you are good at.',
      href: EDIT,
      action: 'Write it',
    });
  }
  const bare = jobs.filter((job) => job.highlights.length === 0);
  if (bare.length > 0) {
    add({
      id: 'no-results',
      title: `Say what you did at ${listed(bare.map((job) => job.company))}`,
      detail:
        bare.length === 1
          ? 'This job has a title and nothing under it.'
          : 'These jobs have a title and nothing under them.',
      href: EDIT,
      action: 'Add lines',
    });
  }
  const lines = jobs.flatMap((job) => job.highlights);
  const plain = lines.filter((line) => !hasFigure(line));
  if (lines.length > 0 && plain.length * 2 > lines.length) {
    add({
      id: 'no-figure',
      title: 'Put a number where you have one',
      detail: `${count(plain.length, 'line', 'lines')} of ${lines.length} ${plain.length === 1 ? 'has' : 'have'} no figure. How many, how much or how fast says more than an adjective.`,
      href: EDIT,
      action: 'Edit lines',
    });
  }
  const undated = jobs.filter((job) => job.startYear === null);
  if (undated.length > 0) {
    add({
      id: 'no-dates',
      title: `Add dates for ${listed(undated.map((job) => job.company))}`,
      detail: 'Recruiters look for when a job began and ended.',
      href: EDIT,
      action: 'Add dates',
    });
  }
  const gap = longestGap(jobs, today);
  if (gap) {
    add({
      id: 'gap',
      title: gap.before
        ? `${count(gap.months, 'month', 'months')} between ${gap.after} and ${gap.before}`
        : `${count(gap.months, 'month', 'months')} since ${gap.after}`,
      detail:
        'Breaks are normal. If you studied, freelanced or took leave, a line saying so helps.',
      href: EDIT,
      action: 'Add a line',
    });
  }
  const pages = estimatePages(buildResume(source, settings), settings.format);
  if (pages > 2) {
    add({
      id: 'too-long',
      title: `Bring it down from about ${pages} pages to two`,
      detail: 'Hide older jobs or weaker lines. They stay on your profile.',
      href: '#content',
      action: 'Choose lines',
    });
  }
  if (NOT_IN_PDF.test(JSON.stringify(source))) {
    add({
      id: 'letters',
      title: 'Some letters may be missing in the PDF',
      detail: 'The PDF can show English and Hindi letters. Use the Word file for other scripts.',
      href: '#download',
      action: 'See downloads',
    });
  }
  return list.slice(0, MAX_ITEMS);
}
