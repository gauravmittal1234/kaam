// The price page says what the app sells, only while the setting is on, and its answer is the least that covers the need.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drawWeeks, leastFor } from './plans.mjs';

const at = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const made = [];
function build(settings) {
  const out = mkdtempSync(join(tmpdir(), 'rolish-prices-')); made.push(out);
  execFileSync('python3', [new URL('../build.py', import.meta.url).pathname], { env: { PATH: process.env.PATH, HOME: process.env.HOME, ROLISH_APP_URL: 'https://app.example.test', ROLISH_SITE_OUT: out, ...settings } });
  return { read: (name) => readFileSync(join(out, name), 'utf8'), names: readdirSync(out, { recursive: true }).map(String).filter((n) => /\.(html|js|xml|txt|css|json|md)$/.test(n)) };
}
after(() => made.forEach((out) => rmSync(out, { recursive: true, force: true })));
const CLOSED = { ROLISH_PRICES_OPEN: '0' }, OFFER = { ROLISH_FOUNDING_OFFER: '1' };
const [off, prices, offer, both] = [CLOSED, {}, { ...CLOSED, ...OFFER }, OFFER].map(build);
const app = at('../../app/src/modules/plans/plans.ts');
const PLANS = JSON.parse(prices.read('parts/pricing.js').match(/const PLANS = (.*);\n/)[1]);
const seekers = PLANS.candidate, rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
const sums = Object.values(PLANS).flatMap((s) => s.plans.map((p) => p.price));

test('with the prices open every price, day and count of the app is on the page', () => {
  const sold = [...app.matchAll(/pricePaise: ([\d_]+),\n\s+extras: \{(.*?)\}/g)], page = prices.read('pricing.html');
  assert.equal(sold.length, 4);
  for (const [, paise, extras] of sold) {
    assert.ok(page.includes(rupees(+paise.replaceAll('_', '') / 100)), paise);
    for (const [, n] of extras.matchAll(/: (\d+)/g)) assert.ok(page.includes(`${n} from the pass`) || page.includes(`data-extra="${n}"`), `${n} from the pass`);
  }
  for (const [, n] of app.matchAll(/freePerMonth: (\d+)/g)) assert.ok(page.includes(`<b>${n}</b> `), `${n} free`);
  assert.ok(prices.read('compare/index.html').includes(rupees(sums[0])));
});
const others = readdirSync(new URL('./compare/', import.meta.url)).filter((n) => n !== 'rolish.json').flatMap((n) => Object.values(JSON.parse(at(`./compare/${n}`)).facts).map((f) => f.say)).filter((say) => say.includes('₹'));
test('with them closed no page, script or picture text has a price or a count of ours', () => {
  for (const site of [off, offer]) for (const name of site.names) {
    // Other sellers ask for some of the same sums, so what is said of them is taken out first.
    const words = others.reduce((all, say) => all.replaceAll(say, ''), site.read(name));
    for (const n of [...sums, 14998, 498, 1498]) assert.ok(!words.includes(rupees(n)) && !new RegExp(`(price|content)":\\s*"?${n}\\b`).test(words), `${name}: ${n}`);
    assert.doesNotMatch(words, /data-extra=|\d+ from the pass|team pass, ₹|"pricePaise"|"extras":/, name);
  }
  for (const fact of Object.values(JSON.parse(at('./compare/rolish.json')).facts)) assert.doesNotMatch(fact.say, /₹/);
  assert.match(off.read('parts/pricing.js'), /const PLANS = null;/);
  assert.match(off.read('pricing.html'), /Prices come before anybody is asked to pay/);
  for (const file of ['../og/image.html', '../img/logo.svg']) assert.doesNotMatch(at(file), /₹/);
});
test('the founding offer has a setting of its own, and says what it is worth only with the prices open', () => {
  for (const [site, has, worth] of [[off, false, false], [prices, false, false], [offer, true, false], [both, true, true]]) {
    const page = site.read('pricing.html');
    assert.equal(page.includes('first 100 companies'), has);
    assert.equal(page.includes('mailto:support@rolish.in?subject='), has);
    assert.equal(page.includes('₹14,998'), worth);
    if (!has) for (const name of site.names) assert.doesNotMatch(site.read(name), /100 companies|[Ff]ounding|14,998|14998|p-deal/, name);
  }
});
test('in all four, every button on a plan leads somewhere, nothing can be bought, and the words are complete', () => {
  for (const site of [off, prices, offer, both]) {
    const page = site.read('pricing.html');
    for (const [card] of page.matchAll(/<li class="px-c .*?<!--c-->/gs)) {
      if (card.includes('No price yet')) continue; // with the prices closed, a pass has no button
      const [, to] = card.match(/<a class="btn[^"]*" href="([^"]+)"/);
      assert.ok(to.startsWith('https://app.example.test/sign-in') || (to[0] === '#' && page.includes(`id="${to.slice(1)}"`)) || site.names.includes(`${to.slice(1)}index.html`), to);
    }
    assert.doesNotMatch(page, /checkout|\{\w*\}|None|undefined/);
    assert.match(page, /within 7 days, if nothing from the pass was used/);
    assert.match(page, /Can I buy a pass today\?[\s\S]{0,80}Not yet\./);
    assert.doesNotMatch(page, /private testing/i);
  }
});
test('the refund rule is the one in the app, on the page and in the policy', () => {
  assert.match(app, /REFUND_DAYS = 7;/);
  assert.match(app, /A pass nobody has used is refunded in full if you ask within 7 days of paying\./);
  assert.match(at('../pricing.html'), /<b>7 days<\/b>to ask for all of your money back, if you used nothing from the pass/);
  assert.match(at('../policies/refunds.md'), /within 7 days of paying, and nothing from the pass was used:\*\* full refund/);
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
  assert.deepEqual(leastFor(seekers, { pitch: 3 }, 4).starts, [2], 'a pass starts in the week Free runs out');
});
test('nothing is counted twice, and a pass never gives more than it holds', () => {
  for (const passes of [[], [seekers.plans[0]], [seekers.plans[1]]]) {
    const drawn = drawWeeks(seekers.features, { pitch: 12 }, 12, passes).drawn.pitch.flat();
    assert.equal(drawn.length, 144);
    assert.equal(drawn.filter((x) => x === 'free').length, 15);
    assert.equal(drawn.filter((x) => x === 'pass').length, passes[0]?.extras.pitch ?? 0);
  }
});
