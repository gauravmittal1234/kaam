// The price page says what the app sells, and its answer is the least that covers the need.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawWeeks, leastFor } from './plans.mjs';

const at = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const page = at('../pricing.html'), app = at('../../app/src/modules/plans/plans.ts');
const PLANS = JSON.parse(at('../parts/pricing.js').match(/const PLANS = (.*);\n/)[1]);
const seekers = PLANS.candidate;

test('every price, day and count in the app is on the page', () => {
  const sold = [...app.matchAll(/pricePaise: ([\d_]+),\n\s+extras: \{(.*?)\}/g)];
  assert.equal(sold.length, 4);
  for (const [, paise, extras] of sold) {
    assert.ok(page.includes(`₹${(+paise.replaceAll('_', '') / 100).toLocaleString('en-IN')}`), paise);
    for (const [, n] of extras.matchAll(/: (\d+)/g)) assert.ok(page.includes(`<b>${n}</b> more`), `${n} more`);
  }
  for (const [, n] of app.matchAll(/freePerMonth: (\d+)/g)) assert.ok(page.includes(`<b>${n}</b> `), `${n} free`);
});
test('the pages about others say the same price for Rolish', () => {
  const said = at('./compare/rolish.json');
  for (const p of [...PLANS.candidate.plans, PLANS.hiring.plans[0]]) assert.ok(said.includes(`₹${p.price.toLocaleString('en-IN')} for ${p.days}`), p.name);
});
test('free is the answer when free is enough', () => {
  const a = leastFor(seekers, { pitch: 1, prep: 0, practice_answer: 5 }, 12);
  assert.deepEqual([a.passes.length, a.price, a.short], [0, 0, false]);
});
test('it takes the cheapest: one short pass, then two, then the long one', () => {
  const need = (pitch, weeks) => { const a = leastFor(seekers, { pitch }, weeks); return [a.passes.map((p) => p.days), a.short]; };
  assert.deepEqual(need(3, 4), [[30], false]);
  assert.deepEqual(need(4, 8), [[30, 30], false]);
  assert.deepEqual(need(4, 12), [[90], false]);
  assert.deepEqual(need(12, 12), [[90], true]);
});
test('nothing is counted twice, and a pass never gives more than it holds', () => {
  for (const passes of [[], [seekers.plans[0]], [seekers.plans[1]]]) {
    const drawn = drawWeeks(seekers.features, { pitch: 12 }, 12, passes).pitch.flat();
    assert.equal(drawn.length, 144);
    assert.equal(drawn.filter((x) => x === 'free').length, 15);
    assert.equal(drawn.filter((x) => x === 'pass').length, passes[0]?.extras.pitch ?? 0);
  }
});
test('nothing is for sale yet, and the page says so at the top', () => {
  assert.match(page, /Today everything is free, because Rolish is in private testing\. These prices start when plans open\./);
  assert.doesNotMatch(page, /href="[^"]*(checkout|\/plans)/);
});
