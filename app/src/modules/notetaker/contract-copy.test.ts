import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

/** The extension and the server must speak the same contract, byte for byte. */
it('the app’s copy of the contract is the extension’s own file', () => {
  const theirs = path.resolve(process.cwd(), '../extension/src/contract.ts');
  const ours = path.resolve(process.cwd(), 'src/modules/notetaker/contract.ts');
  expect(readFileSync(ours, 'utf8')).toBe(readFileSync(theirs, 'utf8'));
});
