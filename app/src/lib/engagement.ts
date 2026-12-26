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

export type RatePeriod = 'month' | 'day' | 'project';
export const RATE_PERIOD_TEXT: Record<RatePeriod, string> = {
  month: 'a month',
  day: 'a day',
  project: 'for the project',
};
