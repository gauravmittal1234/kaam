import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** The code that decides a score. `rules.test.ts` fails when a file that belongs here is missing. */
export const RULE_FILES = [
  'lib/engagement.ts',
  'lib/remember.ts',
  'lib/title-kind.ts',
  'lib/title-words.ts',
  'lib/work-years.ts',
  'modules/matching/recompute.ts',
  'modules/matching/schema.ts',
  'modules/matching/score.ts',
  'modules/matching/types.ts',
  'modules/matching/years.ts',
  'modules/roles/abroad.ts',
  'modules/roles/location.ts',
  'modules/roles/place.ts',
];

let known: string | null = null;

/**
 * Changes when that code does, so that nobody has to remember to say so: scores kept from
 * before are then worked out again. Where the code cannot be read, nothing is taken as the same
 * after a restart.
 */
export function scoringRules(): string {
  if (known) return known;
  try {
    const hash = createHash('sha256');
    for (const file of RULE_FILES) {
      hash.update(readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), 'src', file)));
    }
    known = hash.digest('hex');
  } catch {
    known = randomUUID();
  }
  return known;
}
