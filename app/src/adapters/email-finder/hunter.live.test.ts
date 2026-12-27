import { describe, expect, it } from 'vitest';
import { createLogger } from '@/lib/logger';
import { HunterEmailFinder } from './hunter';

/**
 * Asks the real Hunter service once per call, with the public key from its documentation that
 * always gives the same made-up answer and costs nothing. Skipped unless LIVE_HUNTER=1:
 *
 *   LIVE_HUNTER=1 npx vitest run src/adapters/email-finder/hunter.live.test.ts
 */
describe.skipIf(process.env.LIVE_HUNTER !== '1')('Hunter, the real service', () => {
  const lines: string[] = [];
  const finder = new HunterEmailFinder({
    apiKey: 'test-api-key',
    credits: { reserve: async () => ({ settle: async () => undefined }) },
    logger: createLogger({ level: 'debug', write: (line) => lines.push(line) }),
  });

  it('takes our requests and answers in the shape we read', async () => {
    const people = await finder.findPeople({
      companyDomain: 'stripe.com',
      departments: ['it'],
      seniorities: ['senior', 'executive'],
      limit: 10,
    });
    // Counts only: even the sample answer may name somebody.
    process.stdout.write(`live hunter: people=${people.length} log=${lines.join('')}\n`);
    expect(Array.isArray(people)).toBe(true);
    const found = await finder.findWorkEmail({
      fullName: 'Sample Person',
      companyDomain: 'stripe.com',
    });
    process.stdout.write(`live hunter: address=${found !== null}\n`);
    expect(found).not.toBeNull();
  }, 60_000);
});
