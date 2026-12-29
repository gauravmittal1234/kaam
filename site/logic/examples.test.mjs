// The examples on the site show real open jobs. A real company is never shown with a reply, a person or an offer,
// and one small "Example" stands where a sentence about made-up people used to be.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(site + p, 'utf8');
const data = JSON.parse(read('logic/pages/pitches.json')), counted = JSON.parse(read('logic/jobs.json'));
const real = Object.values(data.companies).map((c) => c.name);
const built = readdirSync(site, { recursive: true }).map(String).filter((f) => /\.(html|js|xml|txt)$/.test(f) && !/^(logic|content|og|policies)\//.test(f));

test('no page says that its examples are made up', () => {
  assert.ok(built.length > 40);
  for (const f of built) assert.doesNotMatch(read(f), /made[- ]up|fictional|(people|company|companies|person)[^.<]{0,40}(is|are) invented|invented (person|example)/i, f);
});
test('every job in the examples is at a company whose board was counted, and was seen open near that day', () => {
  const boards = counted.byCompany.map((c) => c.name);
  for (const n of real) assert.ok(boards.includes(n), `${n} is not in jobs.json`);
  assert.ok(Math.abs(new Date(data.seen) - new Date(counted.counted)) <= 14 * 864e5, 'look the jobs in pitches.json up again, then change "seen"');
  for (const [k, p] of Object.entries(data.pitches)) for (const f of ['role', 'city', 'post', 'noticed']) assert.ok(p[f], `${k} has no ${f}`);
});
test('a real company is named beside its job, and never beside a reply, an offer or a hiring team', () => {
  const home = read('logic/pages/home.html'), scene = (c) => home.slice(home.indexOf(`scene ${c}"`), home.indexOf('</li>\n', home.indexOf(`scene ${c}"`)));
  for (const c of ['s-reply', 's-offer']) { const s = scene(c); assert.ok(s.includes('class="eg"'), c); assert.doesNotMatch(s, /\{(company|role|title|letter)\}/, c); }
  for (const f of ['hiring.html', 'trust.html', 'pricing.html', 'start.html']) for (const n of real) assert.ok(!read(f).includes(n), `${f} names ${n}`);
  for (const p of Object.values(data.people)) for (const n of real) assert.ok(!JSON.stringify(p).includes(n), `${p.who} is placed at ${n}`);
  for (const f of ['index.html', 'insiders.html']) assert.match(read(f), /Rolish has no tie to these companies/, f);
});
