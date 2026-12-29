/* The three questions on the first page are the app's own, with the app's own idea of a good length. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const ours = JSON.parse(read('./practice.json'));
const bank = read('../../app/src/modules/practice/bank.ts'), measure = read('../../app/src/modules/practice/measure.ts'), types = read('../../app/src/modules/practice/types.ts');

test('each question and each point stands in the app’s bank', () => {
  for (const { q, needs } of ours) for (const words of [q, ...needs]) assert.ok(bank.includes(`'${words}'`), words);
});
test('a good length is the app’s own, and so is the longest answer', () => {
  for (const { kind, from, to } of ours) assert.match(measure, new RegExp(`${kind}: \\{ from: ${from}, to: ${to} \\}`));
  assert.match(types, /MAX_SECONDS = 180/);
  assert.match(types, /LENGTHS = \[3, 5, 8\]/);
});
test('the page works without its script: a question, its points and its length', () => {
  const page = read('../index.html'), part = page.slice(page.indexOf('id="practice"'), page.indexOf('id="check"'));
  for (const words of [ours[0].q, ...ours[0].needs, ours[0].say]) assert.ok(part.includes(words), words);
});
