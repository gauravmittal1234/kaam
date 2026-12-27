import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

it.each([
  ['src/modules/panel/contract.ts', 'contract.ts'],
  // What counts as a profile address must be the same on both sides.
  ['src/modules/network/linkedin.ts', 'linkedin.ts'],
])('%s and the side panel’s copy are the same file', (ours, theirs) => {
  const read = (file: string) => readFileSync(path.resolve(process.cwd(), file), 'utf8');
  expect(read(`../extension/panel/${theirs}`)).toBe(read(ours));
});
