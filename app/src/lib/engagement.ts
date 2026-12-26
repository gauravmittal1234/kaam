/** The kinds of work a role, an offer or a preference can be for. Safe to import anywhere. */

export const ENGAGEMENTS = ['full_time', 'contract', 'project'] as const;
export type Engagement = (typeof ENGAGEMENTS)[number];

export const ENGAGEMENT_LABEL: Record<Engagement, string> = {
  full_time: 'Full time',
  contract: 'Contract',
  project: 'One-off project',
};
export const MAX_CONTRACT_MONTHS = 60;
export const monthsText = (months: number): string =>
  months === 1 ? '1 month' : `${months} months`;

/** "Contract for 3 months", as a posting or a preference would say it. */
export const engagementText = (engagement: Engagement, contractMonths: number | null): string =>
  engagement === 'contract' && contractMonths
    ? `Contract for ${monthsText(contractMonths)}`
    : ENGAGEMENT_LABEL[engagement];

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
