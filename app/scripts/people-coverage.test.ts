import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EmailFinderError } from '@/ports/email-finder';
import { resetPorts } from '@/ports/registry';
import { setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { coverageText, measureCoverage, planCoverage, readArguments } from './people-coverage';

const DOMAIN = 'tidewater.example';
let world: PitchWorld;
beforeEach(async () => {
  world = await setUpPitchWorld({ sizeBand: '51-200' });
  world.finder.addPerson(DOMAIN, {
    fullName: 'Meera Placeholder',
    position: 'Head of Product',
    department: 'product',
    isVerified: true,
  });
});
afterEach(() => resetPorts());

describe('people:test', () => {
  it('reads how many companies to try, and whether credits may be spent', () => {
    expect(readArguments([])).toEqual({ limit: 50, mayAsk: false });
    expect(readArguments(['--limit', '5', '--yes'])).toEqual({ limit: 5, mayAsk: true });
    for (const bad of [['--limit'], ['--limit', '0'], ['--limit', 'x'], ['--force']]) {
      expect(() => readArguments(bad)).toThrow(/--limit/);
    }
  });

  it('says beforehand how many credits it could use, and asks nobody', async () => {
    const plan = await planCoverage(50);
    expect(plan.roles).toHaveLength(1);
    // Product and HR.
    expect(plan.mostCredits).toBe(2);
    expect(world.finder.searches).toHaveLength(0);
  });

  it('counts who was found, and prints no name and no address', async () => {
    const { roles } = await planCoverage(50);
    const text = coverageText(await measureCoverage(roles));
    expect(text).toMatch(/Hiring manager: found 1 of 1 \(1 verified\)/);
    expect(text).toMatch(/Recruiter: found 0 of 1/);
    expect(text).toContain('Head of Product');
    expect(text).not.toMatch(/Meera|@/);
  });

  it('stops at the credit limit and says so', async () => {
    world.finder.failure = new EmailFinderError('limit_reached', 'no');
    const { roles } = await planCoverage(50);
    const result = await measureCoverage([...roles, ...roles]);
    expect(result.rows).toHaveLength(0);
    expect(coverageText(result)).toMatch(/credits are used up/);
  });
});
