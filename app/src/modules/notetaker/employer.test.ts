import { expect, it } from 'vitest';
import { findEmployerPolicy } from './employer-policies';
import { EMPLOYER_POLICIES } from './employer-policy-list';

it('every entry has an https source, a date and our own summary', () => {
  expect(EMPLOYER_POLICIES.length).toBeGreaterThan(0);
  for (const entry of EMPLOYER_POLICIES) {
    expect(new URL(entry.sourceUrl).protocol).toBe('https:');
    expect(entry.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(entry.summary.length).toBeGreaterThan(20);
  }
});

it('matches by the company-name rules, and not by resemblance', () => {
  for (const name of [
    'Thoughtworks',
    'ThoughtWorks, Inc.',
    'Thoughtworks Technologies (India) Pvt Ltd',
  ]) {
    expect(findEmployerPolicy(name)?.policy, name).toBe('forbids');
  }
  for (const name of ['Thoughtworks Alumni Club', 'Thought', 'Tidewater Pay (fictional)', '']) {
    expect(findEmployerPolicy(name), name).toBeNull();
  }
});
