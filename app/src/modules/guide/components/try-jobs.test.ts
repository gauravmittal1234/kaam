import { describe, expect, it } from 'vitest';
import { rankJobs } from './try-jobs';

describe('the made-up jobs of How Rolish works', () => {
  it('put the job that asks for what you have, where you want it, first', () => {
    const [first, ...rest] = rankJobs({ skills: ['SQL', 'Payments'], city: 'Bengaluru', pay: 30 });
    expect(first).toMatchObject({ id: 'onboarding', score: 100, hasAll: true });
    expect(first?.why).toBe('Asks for SQL and Payments. You have both');
    expect(rest.every((job) => job.score < 100)).toBe(true);
  });

  it('sort again when a wish changes, and say what is missing', () => {
    const jobs = rankJobs({ skills: ['User research'], city: 'Pune', pay: 20 });
    expect(jobs[0]?.id).toBe('research');
    expect(jobs.find((job) => job.id === 'growth')?.why).toBe(
      'You have User research. It also asks for Pricing',
    );
  });

  it('claim nothing for somebody who picks no skill', () => {
    const jobs = rankJobs({ skills: [], city: 'Remote', pay: 40 });
    expect(jobs.every((job) => job.score < 60 && job.why.startsWith('Asks for'))).toBe(true);
  });
});
