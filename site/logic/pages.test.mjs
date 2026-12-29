// The first page is written twice: once by Python when the site is built, and once in the browser when a visitor chooses.
// These say the same words, or this fails. The pay on the page is checked against the calculator too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { factsOf } from './facts.mjs';
import { inHand } from './salary.mjs';

const site = fileURLToPath(new URL('..', import.meta.url));
const data = JSON.parse(readFileSync(new URL('./pages/pitches.json', import.meta.url), 'utf8'));
const python = (code) => JSON.parse(execFileSync('python3', ['-c', `import json,sys;sys.path.insert(0,'.');from logic.pages import pages as p;print(json.dumps(${code}))`], { cwd: site, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }));

test('every pitch reads the same from the build and in the browser', () => {
  const works = Object.keys(data.people), companies = Object.keys(data.companies);
  assert.ok(works.length * companies.length >= 12);
  for (const w of works) for (const c of companies) { const { line, ...mine } = factsOf(data, w, c); assert.deepEqual(mine, python(`p.facts('${w}','${c}')`), `${w} and ${c}`); }
});

test('the pay on the first page is what the calculator gives', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), money = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  const got = inHand({ ctc: 1500000, professionalTax: 2500 });
  assert.ok(html.includes(money(got.month)), `${money(got.month)} is not on the first page`);
});
