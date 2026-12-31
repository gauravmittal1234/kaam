/**
 * The published figures the funnel's targets come from, and nothing else holds them.
 * Checked at the source on 27 December 2026. Every target on a screen is worked out from
 * the rates here. Safe to import from client components.
 */

export const SOURCE = {
  publisher: 'Ashby',
  title: 'Recruiter Productivity, 2026 Talent Trends Report',
  url: 'https://www.ashbyhq.com/talent-trends-report/reports/2023-recruiter-productivity-trends-report',
  sample: '109 million applications to 247,000 jobs',
  period: 'January 2021 to March 2026',
  checkedOn: '27 December 2026',
} as const;

/** Of applications, the part that reaches an interview; of those, the part that reaches an offer. */
export const PUBLISHED = {
  technical: { toInterview: 0.036, toOffer: 0.073 },
  business: { toInterview: 0.047, toOffer: 0.104 },
} as const;
export type RoleGroup = keyof typeof PUBLISHED;

export const ROLE_TYPES = [
  'engineering',
  'data',
  'product',
  'design',
  'sales',
  'marketing',
  'operations',
  'support',
  'finance',
  'people',
  'legal',
] as const;
export type RoleType = (typeof ROLE_TYPES)[number];

export const ROLE_TYPE_LABEL: Record<RoleType, string> = {
  engineering: 'Engineering',
  data: 'Data',
  product: 'Product',
  design: 'Design',
  sales: 'Sales',
  marketing: 'Marketing',
  operations: 'Operations',
  support: 'Customer support',
  finance: 'Finance',
  people: 'People',
  legal: 'Legal',
};

/** The nearer of the source's two groups (decision 490). */
export const GROUP_OF: Record<RoleType, RoleGroup> = {
  engineering: 'technical',
  data: 'technical',
  product: 'technical',
  design: 'technical',
  sales: 'business',
  marketing: 'business',
  operations: 'business',
  support: 'business',
  finance: 'business',
  people: 'business',
  legal: 'business',
};

/** Their own rate replaces the published one from here on: both must be reached. */
export const OWN_RATE_FROM = { applied: 20, interviews: 3 } as const;

export const WEEKLY_GOAL = { min: 1, max: 40, usual: 5 } as const;
/** Weeks drawn, the current one included. */
export const WEEKS_SHOWN = 8;
