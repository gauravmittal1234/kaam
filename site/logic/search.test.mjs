import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inShort, inWordsOf, layOut, PICTURE, readCounts, weakStep } from './search.mjs';
import { peekChart } from './peek-chart.mjs';
const c = (applied, replied, interviews, offers) => ({ applied, replied, interviews, offers });

test('four boxes are read, an empty one after the first is nought', () => {
  assert.deepEqual(readCounts(c('1,200', '14', '', ' 0 ')).counts, c(1200, 14, 0, 0));
  assert.ok(readCounts(c('', '1', '', '')).faults.applied);
  for (const wrong of ['-3', '4.5', 'ten', '10000', '1e3']) assert.ok(readCounts(c('60', wrong, '0', '0')).faults.replied, wrong);
  assert.ok(readCounts(c('0', '0', '0', '0')).faults.applied);
});
test('numbers that cannot be are explained, with one that can', () => {
  assert.equal(readCounts(c('60', '70', '6', '1')).faults.applied.fix, 70);
  assert.equal(readCounts(c('60', '14', '6', '9')).faults.interviews.fix, 9);
  const typed = c('5', '6', '7', '8');
  for (let i = 0; i < 6 && !readCounts(typed).counts; i += 1) for (const [step, f] of Object.entries(readCounts(typed).faults)) typed[step] = String(f.fix);
  assert.deepEqual(readCounts(typed).counts, c(8, 8, 8, 8), 'pressing the buttons always ends well');
});
test('one honest line, about these numbers only', () => {
  assert.equal(weakStep(c(60, 14, 6, 0)).step, 'offer');
  assert.equal(weakStep(c(60, 5, 3, 0)).step, 'reply');
  assert.equal(weakStep(c(20, 15, 1, 0)).step, 'interview');
  assert.equal(weakStep(c(40, 0, 0, 0)).step, 'reply');
  assert.equal(weakStep(c(4, 0, 0, 0)).step, null, 'too few to say');
  assert.match(weakStep(c(4, 0, 0, 0)).say, /too few/);
  assert.match(weakStep(c(60, 14, 6, 1)).say, /^You have an offer, and one is enough/);
  assert.match(weakStep(c(1, 1, 1, 1)).say, /No step stands out/);
  for (const x of [c(60, 14, 6, 1), c(9999, 9998, 9990, 5000), c(20, 10, 5, 0), c(20, 8, 0, 0)]) assert.doesNotMatch(weakStep(x).say, /average|%|india|—/i);
});
test('the sample on the page is worked out', () => {
  const page = readFileSync(new URL('../content/tools/job-search-chart.md', import.meta.url), 'utf8');
  assert.ok(page.includes(weakStep(c(60, 14, 6, 1)).say));
});
test('the picture is true to the numbers and stays inside its frame', () => {
  const { bars } = layOut(c(60, 14, 6, 1)), [applied, replied] = bars;
  assert.ok(Math.abs(replied.h / applied.h - 14 / 60) < 1e-9);
  for (const x of [c(60, 14, 6, 1), c(9999, 1, 1, 0), c(9999, 9998, 9990, 5000), c(1, 1, 1, 1), c(1, 0, 0, 0), c(30, 30, 0, 0)]) {
    const all = layOut(x);
    for (const b of all.bars) { assert.ok([b.x, b.y, b.h].every(Number.isFinite)); assert.ok(b.y + Math.max(b.h, 80) < 985, JSON.stringify([x, b])); }
    for (const f of all.flows) assert.ok(Object.values(f).every((v) => typeof v === 'string' || Number.isFinite(v)));
    assert.ok(all.bars.every((b) => b.x + PICTURE.bar <= PICTURE.size));
  }
});
test('the picture has words', () => {
  assert.equal(inShort(c(60, 14, 6, 1), '4 months'), '1 offer from 60 applications, 4 months');
  assert.equal(inShort(c(1, 0, 0, 0)), '1 application so far');
  assert.match(inWordsOf(c(60, 14, 6, 1)), /14 replies, 46 with no reply/);
});
test('the small chart on the card is up to date', () => {
  assert.equal(readFileSync(new URL('./peek-chart.svg', import.meta.url), 'utf8'), peekChart(), 'run node site/logic/peek-chart.mjs');
});
