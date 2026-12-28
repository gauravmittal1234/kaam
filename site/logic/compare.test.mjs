import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const here = new URL('compare/', import.meta.url), pages = new URL('../content/compare/', import.meta.url);
const all = Object.fromEntries(readdirSync(here).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(new URL(f, here), 'utf8'))]));
const words = Object.fromEntries(readdirSync(pages).map((f) => [f.slice(0, -3), readFileSync(new URL(f, pages), 'utf8')]));

test('every fact has a source we can open and the day it was read', () => {
  for (const [name, p] of Object.entries(all)) {
    for (const [key, { say, source }] of Object.entries(p.facts)) {
      assert.ok(say.trim(), `${name}.${key} says nothing`);
      assert.ok(p.sources[source], `${name}.${key} has no source`);
      assert.doesNotMatch(say, /—|undefined|\bCV\b/, `${name}.${key}`);
    }
    for (const [key, s] of Object.entries(p.sources)) {
      assert.match(s.url, name === 'rolish' ? /^\// : /^https:\/\//, `${name}, source ${key}`);
      assert.match(s.checked, /^\d{4}-\d\d-\d\d$/, `${name}, source ${key}`);
      assert.ok(new Date(s.checked) <= Date.now() + 864e5, `${name}, source ${key} is dated ahead`);
      assert.ok(Object.values(p.facts).some((f) => f.source === key), `${name}, source ${key} backs nothing`);
    }
  }
});
test('the big table and each page have what they need', () => {
  assert.deepEqual(Object.keys(all).filter((name) => all[name].page).sort(), Object.keys(words).sort());
  for (const [name, p] of Object.entries(all)) {
    for (const key of ['what', 'suits', 'price', 'runs']) assert.ok(p.facts[key], `${name} has no "${key}"`);
    if (!p.page) continue;
    assert.ok(p.rows.length >= 8 && p.rows.length <= 10, `${name} has ${p.rows.length} rows`);
    for (const { label, them, us } of p.rows) assert.ok(p.facts[them] && all.rolish.facts[us], `${name}: ${label}`);
    assert.ok(p.rows.some((r) => r.label.startsWith('Price') && r.them === 'price'), `${name} does not show its price`);
  }
});
test('each page says whose it is, and keeps prices in the data', () => {
  for (const [name, text] of Object.entries(words)) {
    assert.ok(text.includes('\n@open\n'), `${name} does not say that Rolish is ours and not open`);
    assert.ok(text.includes('\n@sources'), `${name} lists no sources`);
    assert.doesNotMatch(text, /(₹|\$|Rs\.?)\s?\d/, `${name} has a price in its own words`);
    assert.doesNotMatch(text, /—/, name);
  }
});
