import { describe, expect, it } from 'vitest';
import { missingEnvironmentProblem } from './env';

describe('missingEnvironmentProblem', () => {
  it('refuses a worker that was not told where it is running', () => {
    expect(missingEnvironmentProblem({})).toMatch(/NODE_ENV/);
    expect(missingEnvironmentProblem({ NODE_ENV: '' })).toMatch(/NODE_ENV/);
    expect(missingEnvironmentProblem({ NODE_ENV: '  ' })).toMatch(/NODE_ENV/);
  });

  it('accepts any stated environment: the config check judges the value', () => {
    for (const value of ['production', 'development', 'test']) {
      expect(missingEnvironmentProblem({ NODE_ENV: value })).toBeNull();
    }
  });
});
