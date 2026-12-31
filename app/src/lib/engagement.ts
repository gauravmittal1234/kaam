/** The kinds of work a role, an offer or a preference can be for. Safe to import anywhere. */

export const ENGAGEMENTS = ['full_time', 'contract', 'project'] as const;
export type Engagement = (typeof ENGAGEMENTS)[number];

export const ENGAGEMENT_LABEL: Record<Engagement, string> = {
  full_time: 'Full time',
  contract: 'Contract',
  project: 'One-off project',
};

/** Two more that postings name in words only. A person can look for them and be offered them. */
export const WORK_TERMS = [...ENGAGEMENTS, 'part_time', 'internship'] as const;
export type WorkTerm = (typeof WORK_TERMS)[number];
export const TERM_LABEL: Record<WorkTerm, string> = {
  ...ENGAGEMENT_LABEL,
  part_time: 'Part time',
  internship: 'Internship',
};
const INTERN = /\bintern(?:ship)?s?\b/i;
const PART_TIME = /\bpart[\s-]?time\b/i;

/** Which of them a posting is, by its title and what its board calls it. Null: it does not say. */
export function termOf(job: {
  title: string;
  employmentType: string | null;
  engagement: Engagement | null;
}): WorkTerm | null {
  const said = `${job.title} | ${job.employmentType ?? ''}`;
  if (INTERN.test(said)) return 'internship';
  if (PART_TIME.test(said) && !/full[\s-]?time/i.test(said)) return 'part_time';
  return job.engagement;
}

export const MAX_CONTRACT_MONTHS = 60;
export const monthsText = (months: number): string =>
  months === 1 ? '1 month' : `${months} months`;

/** "Contract for 3 months", as a posting or a preference would say it. */
export const engagementText = (engagement: Engagement, contractMonths: number | null): string =>
  engagement === 'contract' && contractMonths
    ? `Contract for ${monthsText(contractMonths)}`
    : ENGAGEMENT_LABEL[engagement];

/** The kind of work of a posting, in the words used everywhere else. Null: it does not say. */
export const kindOfWorkText = (role: {
  engagement: Engagement | null;
  contractMonths: number | null;
  /** What the company's own job board calls it, when it gives no kind we know. */
  employmentType?: string | null | undefined;
}): string | null =>
  role.engagement && role.engagement !== 'full_time'
    ? engagementText(role.engagement, role.contractMonths)
    : role.employmentType && !/^full[\s-]?time$/i.test(role.employmentType)
      ? role.employmentType
      : role.engagement || role.employmentType
        ? ENGAGEMENT_LABEL.full_time
        : null;

/** Where the work happens, as a role posted on Rolish says it. */
export const WORK_MODES = ['remote', 'hybrid', 'onsite'] as const;
export type WorkMode = (typeof WORK_MODES)[number];
export const WORK_MODE_LABEL: Record<WorkMode, string> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On site',
};

/**
 * The kind of work in one line, the same for the hiring side and for candidates: "Full time ·
 * On site". Empty when the posting says neither.
 */
export function workText(job: {
  engagement: Engagement | null;
  contractMonths: number | null;
  /** What the company's own job board calls it, when it gives no kind we know. */
  employmentType?: string | null | undefined;
  workMode?: WorkMode | null | undefined;
}): string {
  return [kindOfWorkText(job), job.workMode ? WORK_MODE_LABEL[job.workMode] : null]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The same for a row in a list, where only what is not expected is said: full time is not, and
 * remote stands with the place already.
 */
export const workNote = (job: {
  engagement: Engagement | null;
  contractMonths: number | null;
  employmentType?: string | null | undefined;
  workMode?: WorkMode | null | undefined;
}): string | null =>
  workText({
    ...job,
    ...(kindOfWorkText(job) === ENGAGEMENT_LABEL.full_time
      ? { engagement: null, employmentType: null }
      : {}),
    workMode: job.workMode === 'remote' ? null : job.workMode,
  }) || null;

export type RatePeriod = 'month' | 'day' | 'project';
export const RATE_PERIOD_TEXT: Record<RatePeriod, string> = {
  month: 'a month',
  day: 'a day',
  project: 'for the project',
};

/** What pay for each kind of work may be quoted per. The first is the usual one. */
export type PostedPayPeriod = 'year' | RatePeriod;
export const PAY_PERIODS_FOR: Record<Engagement, readonly PostedPayPeriod[]> = {
  full_time: ['year', 'month'],
  contract: ['month', 'day'],
  project: ['project', 'day'],
};

// --- which kind of work a stated pay belongs to ------------------------------------

/** Fewer hours or a place to learn: not comparable with full-time pay or with a full contract. */
const PART_WORK = /\bpart[\s-]?time\b|\bintern(?:ship)?s?\b|\btrainee\b|\bapprentice(?:ship)?\b/i;
/** Work that ends. Plain words for it anywhere, "contract" only in a part of a title set apart for it. */
const SHORT_WORK =
  /\bfixed[\s-]?term\b|\btemp(?:orary)?\b|\bfreelance\b|\bseasonal\b|\bcasual\b|\binterim\b|\bsecondment\b|\b(?:maternity|paternity|parental|leave)[\s-]cover\b|\b\d{1,2}[\s-]*months?\b|\bftc\b/i;
const CONTRACT_LABEL = /contract|consult/i;
const CONTRACT_IN_TITLE =
  /(?:^|[([,|:]|\s[-–—]\s)\s*contract(?:ual)?(?:\s+(?:role|position|basis))?\s*(?:$|[)\],|:]|\s[-–—]\s)/i;

/**
 * The kind of work the pay of a posting is for. Pay is only ever compared between two of
 * the same kind. 'other' is part-time, temporary and similar work, which has no kind of its
 * own here. Null: the posting does not say, and its pay is not by the year, so it could be
 * either. Pay by the year with nothing said is taken as a salary.
 */
export function workKindOf(job: {
  title: string;
  employmentType: string | null;
  engagement: Engagement | null;
  payInterval: string | null;
}): Engagement | 'other' | null {
  const { title, employmentType, engagement, payInterval } = job;
  if (engagement === 'project') return 'project';
  const label = employmentType ?? '';
  if (PART_WORK.test(title) || PART_WORK.test(label)) return 'other';
  if (engagement === 'contract') return 'contract';
  if (
    SHORT_WORK.test(title) ||
    SHORT_WORK.test(label) ||
    CONTRACT_LABEL.test(label) ||
    CONTRACT_IN_TITLE.test(title)
  ) {
    return 'other';
  }
  if (engagement === 'full_time' || /^full[\s-]?time$/i.test(label)) return 'full_time';
  return payInterval === null || payInterval === 'year' || payInterval === 'unstated'
    ? 'full_time'
    : null;
}
