// The first page names companies whose jobs Rolish reads. They are not customers, and the figures must be true on the day they are seen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isOld, KEEP_DAYS } from './jobs.mjs';

const site = fileURLToPath(new URL('..', import.meta.url)), data = JSON.parse(readFileSync(new URL('./jobs.json', import.meta.url), 'utf8'));
const flat = (html) => html.replace(/<(style|script|svg)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
function built(file, look) {
  const out = mkdtempSync(join(tmpdir(), 'rolish-jobs-'));
  try {
    execFileSync('python3', [join(site, 'build.py')], { env: { PATH: process.env.PATH, SITE_URL: 'https://rolish.in', ROLISH_SITE_OUT: out, ROLISH_JOBS_FILE: file(out) }, stdio: ['ignore', 'ignore', 'inherit'] });
    return look(out);
  } finally { rmSync(out, { recursive: true, force: true }); }
}
const board = (out) => readFileSync(join(out, 'index.html'), 'utf8').match(/<section class="board"[\s\S]*?<\/section>/)[0];
const counted = (days) => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
const withDate = (day) => (out) => { const f = join(out, 'jobs-test.json'); writeFileSync(f, JSON.stringify({ ...data, counted: day })); return f; };

test('a count is old after 21 days, and so is one with no day', () => {
  const at = (day) => Date.parse(`${day}T12:00:00+05:30`);
  assert.equal(KEEP_DAYS, 21);
  assert.equal(isOld('2026-12-30', at('2026-12-30')), false); assert.equal(isOld('2026-12-30', at('2027-01-20')), false);
  assert.equal(isOld('2026-12-30', at('2027-01-21')), true); assert.equal(isOld('soon'), true);
  assert.match(readFileSync(join(site, 'build.py'), 'utf8'), /^JOBS_KEEP_DAYS = 21\b/m);
});

test('the figures on the page are those of the file, rounded down, with the disclaimer beside them', () => {
  const html = built(withDate(counted(1)), board), words = flat(html);
  assert.equal(data.jobs, data.byCompany.reduce((n, c) => n + c.jobs, 0)); assert.equal(data.companies, data.byCompany.length);
  const said = +words.match(/Over ([\d,]+) open jobs in India/)[1].replace(/,/g, '');
  assert.ok(said <= data.jobs && data.jobs - said < 100, `${said} for ${data.jobs}`);
  assert.ok(words.includes(`read from ${data.companies} companies’ own job pages`));
  const shown = [...html.matchAll(/class="co">([^<]+)<span class="ct"><span class="sr">, <\/span>(\d+)</g)].map(([, name, n]) => ({ name, jobs: +n }));
  // The companies with the most jobs by name, and how many more there are.
  assert.deepEqual(shown, data.byCompany.slice(0, 23).map(({ name, jobs }) => ({ name, jobs })));
  assert.ok(data.companies <= 23 || words.includes(`and ${data.companies - 23} more`));
  assert.match(words, /not customers or partners of Rolish/); assert.doesNotMatch(html, /<img|<svg/);
});

test('there is one dot for each job, in a place and a kind of work that the page names', () => {
  let fresh = 0;
  for (const c of data.byCompany) {
    assert.equal(c.dots.length, c.jobs * 2, c.name);
    for (let i = 0; i < c.dots.length; i += 2) {
      assert.ok(data.places[c.dots[i].toLowerCase().charCodeAt(0) - 97] && data.works[c.dots.charCodeAt(i + 1) - 97], `${c.name}: ${c.dots.slice(i, i + 2)}`);
      if (c.dots[i] < 'a') fresh += 1;
    }
  }
  assert.equal(fresh, data.newThisWeek);
  const sent = JSON.parse(built(withDate(counted(1)), board).match(/id="dotsData">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(sent, { places: data.places, works: data.works, byCompany: data.byCompany });
});

test('an old count, or none, leaves the names and no figure', () => {
  for (const file of [withDate(counted(KEEP_DAYS + 2)), (out) => join(out, 'nothing.json')]) {
    const html = built(file, board);
    // A digit may stand in a company's own name.
    assert.doesNotMatch(data.byCompany.reduce((words, { name }) => words.replaceAll(name, ''), flat(html)), /\d/); assert.match(html, /Paytm/); assert.match(html, /not customers or partners/); assert.doesNotMatch(html, /data-counted|dotsData/);
  }
});

test('no page claims a customer or a partner', () => {
  built(() => join(site, 'logic', 'jobs.json'), (out) => {
    for (const f of readdirSync(out, { recursive: true }).map(String).filter((n) => n.endsWith('.html'))) {
      const words = flat(readFileSync(join(out, f), 'utf8').replace(/<p class="not-ours">[\s\S]*?<\/p>/g, ' '));
      assert.doesNotMatch(words, /trusted by|\bour (partner|client)s?\b|hiring with rolish/i, f);
      // The guides and the comparisons speak of other people's clients and partners. Our own pages have no reason to.
      if (!f.includes('/') && !/^(privacy|terms|refunds|grievance)/.test(f)) assert.doesNotMatch(words, /\b(partners?|clients?|our customers?)\b/i, f);
    }
  });
});
