import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { text } from './filled.mjs';

test('the tables and samples on the pages are what the tools give today', () => {
  assert.equal(readFileSync(new URL('filled.json', import.meta.url), 'utf8'), text(), 'run: node site/logic/filled.mjs');
});
