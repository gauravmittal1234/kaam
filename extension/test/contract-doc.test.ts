import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as contract from '../src/contract';

const doc = readFileSync(new URL('../API_CONTRACT.md', import.meta.url), 'utf8');

describe('API_CONTRACT.md matches contract.ts', () => {
  it.each(Object.values(contract.PATHS))('names the path %s', (path) => {
    expect(doc).toContain(path);
  });
  it.each([...contract.ERROR_CODES])('explains the error code %s', (code) => {
    expect(doc).toContain(`\`${code}\``);
  });
  it.each(
    Object.keys(contract).filter(
      (k) => k.endsWith('RequestSchema') || k.endsWith('ResponseSchema'),
    ),
  )('refers to the schema %s', (name) => {
    expect(doc).toContain(name);
  });
  it('states the limits the code enforces', () => {
    expect(doc).toContain(String(contract.LIMITS.maxChunksPerTrack));
    expect(doc).toContain(String(contract.LIMITS.maxChunkBytes));
    expect(doc).toContain(contract.CHUNK_MIME);
    expect(doc).toContain(contract.PAGES.connect);
  });
});
