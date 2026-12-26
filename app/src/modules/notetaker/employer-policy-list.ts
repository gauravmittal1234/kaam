/**
 * Employers known to forbid candidates' notetakers. Add an entry only with a public page by
 * the employer itself that says so, and the day it was read. A second-hand report is not
 * enough: a wrong entry tells a candidate something false about an employer.
 */
export interface EmployerPolicy {
  /** Every name the company goes by on job posts. Compared by the usual company-name rules. */
  names: string[];
  policy: 'forbids';
  /** What the page says, in our words. */
  summary: string;
  sourceUrl: string;
  checkedOn: string;
}

export const EMPLOYER_POLICIES: EmployerPolicy[] = [
  {
    names: ['Thoughtworks', 'Thoughtworks India', 'Thoughtworks Technologies India'],
    policy: 'forbids',
    summary:
      'Its AI policy for recruitment bars personal AI notetakers and recording in interviews.',
    sourceUrl: 'https://www.thoughtworks.com/en-in/careers/ai-policy-for-recruitment',
    checkedOn: '2026-12-25',
  },
];
