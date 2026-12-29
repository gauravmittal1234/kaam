import test from 'node:test';
import assert from 'node:assert/strict';
import { cut } from './more.mjs';

test('a long list shows its first few, until all are asked for', () => {
  assert.equal(cut(40, 10, false), 10);
  assert.equal(cut(40, 10, true), 40);
});
test('one or two left over are shown at once', () => {
  assert.equal(cut(12, 10, false), 12);
  assert.equal(cut(13, 10, false), 10);
  assert.equal(cut(0, 10, false), 0);
});
