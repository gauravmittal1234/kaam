import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { choose, daysSince, isOld, isStale, OLD_AFTER, sayCount, STALE_AFTER } from './raised.mjs';

const all = JSON.parse(readFileSync(new URL('raised.json', import.meta.url), 'utf8'));
const page = readFileSync(new URL('../content/recently-funded-startups.md', import.meta.url), 'utf8');

test('every company has a dated report, a jobs link and a job a person saw', () => {
  for (const c of all) {
    assert.ok(c.news.length >= 1 && c.news.every((n) => /^https:\/\//.test(n.url) && /^\d{4}-\d\d-\d\d$/.test(n.checked)), c.name);
    assert.match(c.careers, /^https:\/\//, c.name);
    assert.ok(c.jobs >= 1 && c.titles.length >= Math.min(2, c.jobs), c.name);
    assert.ok(c.date >= '2026-10-01' && c.date <= c.seen, `${c.name} raised on ${c.date}, seen ${c.seen}`);
  }
});
test('no contact details, no long dashes, and no claim that a company hires because it raised', () => {
  const words = JSON.stringify(all.map(({ news, careers, board, ...c }) => c)) + page;
  assert.doesNotMatch(words, /@(?!raised)|\d{10}|—|\bCV\b/);
  assert.doesNotMatch(words, /hiring because|now hiring|just raised/i);
});
test('the age of a round and of the list, on the day it turns', () => {
  assert.equal(daysSince('2026-12-29', '2027-01-01'), 3);
  assert.equal(isOld('2026-10-01', '2026-12-30'), false);
  assert.equal(isOld('2026-10-01', '2026-12-31'), true);
  assert.equal(isStale('2026-12-29', '2027-01-12'), false);
  assert.equal(isStale('2026-12-29', '2027-01-13'), true);
});
test('the page is made and read with the same two limits', () => {
  const marks = readFileSync(new URL('../marks.py', import.meta.url), 'utf8');
  assert.ok(marks.includes(`OLD_AFTER, STALE_AFTER = ${OLD_AFTER}, ${STALE_AFTER} `));
});
test('filters and order', () => {
  const rows = [
    { name: 'A', cities: ['Pune'], work: ['sales'], date: '2026-10-05', jobs: 9 },
    { name: 'B', cities: ['Pune', 'Mumbai'], work: ['design'], date: '2026-12-01', jobs: 2 },
    { name: 'C', cities: ['Mumbai'], work: ['sales', 'design'], date: '2026-11-01', jobs: 30 },
  ];
  const names = (how) => choose(rows, how).map((r) => r.name).join('');
  assert.equal(names({}), 'BCA');
  assert.equal(names({ sort: 'jobs' }), 'CAB');
  assert.equal(names({ city: 'Pune' }), 'BA');
  assert.equal(names({ city: 'Mumbai', work: 'sales' }), 'C');
  assert.equal(names({ city: 'Pune', work: 'finance' }), '');
  assert.equal(sayCount(33, 33), '33 companies');
  assert.equal(sayCount(1, 33), '1 of 33 companies');
});
test('the weekly check and the rules that stop the build (Python)', () => {
  execFileSync('python3', [fileURLToPath(new URL('../check_raised_test.py', import.meta.url))], { stdio: 'pipe' });
});
