import { describe, expect, it } from 'vitest';
import { roleGroupFor } from './role-groups';

describe('roleGroupFor', () => {
  it('sorts a position title by fixed rules', () => {
    const cases: [string, string][] = [
      ['Senior Recruiter', 'recruiting'],
      ['Technical Recruiter', 'recruiting'],
      ['HR Business Partner', 'recruiting'],
      ['Talent Acquisition Lead', 'recruiting'],
      ['Staff Engineer, Payments', 'engineering'],
      ['Software Developer', 'engineering'],
      ['Product Manager', 'product'],
      ['Product Designer', 'design'],
      ['UX Researcher', 'design'],
      ['Account Executive', 'sales_marketing'],
      ['Growth Marketing Manager', 'sales_marketing'],
      ['Co-founder and CEO', 'leadership'],
      ['VP Engineering', 'leadership'],
      ['Head of Product', 'leadership'],
      ['Chartered Accountant', 'other'],
      ['Shredder', 'other'],
      ['', 'other'],
    ];
    for (const [title, group] of cases) expect(roleGroupFor(title), title).toBe(group);
  });

  it('is "other" when there is no position at all', () => {
    expect(roleGroupFor(null)).toBe('other');
  });
});
