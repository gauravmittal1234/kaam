import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { askedFor, sayShown, suited } from './templates.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const read = (path) => readFileSync(at(path), 'utf8');
const { people, templates, choices, roles } = JSON.parse(read('templates.json'));
const ids = templates.map((t) => t.id), css = read('../site.css'), marks = read('../marks.py');
const app = '../../app/src/modules/resumes/', stories = read(`${app}templates.ts`);
/** Types with an address that no longer exist in the app. Their files stay, so that an old link still gives what it gave. */
const BEFORE = ['modern', 'studio', 'compact', 'impact', 'statement', 'consulting'];
/** Every file we offer, and the person in it. */
const files = [
  ...templates.map((t) => [`templates/${t.id}`, people[t.person], t.id]),
  ...Object.entries(roles).flatMap(([role, r]) => r.files.map((f) => [`roles/${role}-${f}`, people[r.person], f])),
];

/** The parts of a zip, by name. */
function unzip(b) {
  const out = {}; let end = b.length - 22; while (b.readUInt32LE(end) !== 0x06054b50) end--;
  for (let i = 0, p = b.readUInt32LE(end + 16); i < b.readUInt16LE(end + 10); i++) {
    const size = b.readUInt32LE(p + 20), name = b.readUInt16LE(p + 28), start = b.readUInt32LE(p + 42);
    const from = start + 30 + b.readUInt16LE(start + 26) + b.readUInt16LE(start + 28), body = b.subarray(from, from + size);
    out[b.toString('utf8', p + 46, p + 46 + name)] = (b.readUInt16LE(p + 10) ? inflateRawSync(body) : body).toString('utf8');
    p += 46 + name + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}
const flat = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const when = (m) => (m ? `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}` : 'present');
const PLAIN = marks.match(/^PLAIN = \((.*)\)/m)[1].match(/\w+/g);
/** What the page says we checked in the five for online forms: the name first, every line there, the jobs in order. */
function whole(text, p, file, id) {
  if (!PLAIN.includes(id)) return reaches(text, p, file, id);
  // A letter or a date may be broken over two lines in a narrow column, so spaces do not count.
  const words = flat(text).replaceAll(' ', ''), has = (s) => assert.ok(words.includes(flat(s).replaceAll(' ', '')), `${file} has lost "${s}"`);
  assert.ok(words.startsWith(flat(p.name).replaceAll(' ', '')), `${file} does not start with the name`);
  for (const s of [p.email, p.phone, p.city, ...(p.link ? [p.link] : []), ...p.skills, ...p.education.flatMap((e) => [e.place, `${e.start} to ${e.end}`])]) has(s);
  for (const j of p.jobs) for (const s of [j.title, j.company, when(j.start), when(j.end), ...j.lines]) has(s);
  const heading = words.lastIndexOf('experience'), order = p.jobs.map((j) => words.indexOf(flat(j.title + when(j.start)).replaceAll(' ', '')));
  if (order.every((n) => n >= 0)) assert.deepEqual(order, [...order].sort((a, b) => a - b), `${file} has its jobs out of order`);
  const places = p.jobs.map((j) => words.indexOf(when(j.start).toLowerCase().replaceAll(' ', ''), heading));
  assert.deepEqual(places, [...places].sort((a, b) => a - b), `${file} has its jobs out of order`);
}

/** And in the others: the name, the ways to reach the person, and every employer. A flyer names the two latest. */
function reaches(text, p, file, id) {
  const words = flat(text).replaceAll(' ', '');
  for (const s of [p.name, p.email, p.phone, ...(id === 'handbill' ? [] : [p.city]), ...p.jobs.slice(0, id === 'handbill' ? 2 : 99).map((j) => j.company)]) assert.ok(words.includes(flat(s).replaceAll(' ', '')), `${file} has lost "${s}"`);
}

test('the choice shows what suits, best first', () => {
  assert.deepEqual(suited(ids, choices, 'first').slice(0, 2), ['starter', 'campus']);
  assert.deepEqual(suited(ids, choices, 'leading').slice(0, 2), ['leader', 'biography']);
  for (const none of ['all', '', undefined, 'nonsense']) assert.deepEqual(suited(ids, choices, none), ids);
  assert.equal(sayShown(30, 30), '30 types');
  assert.equal(sayShown(4, 30), '4 of 30 types, best first.');
});
test('a link kept from before the thirty opens the nearest story', () => {
  for (const old of ['switch', 'sales', 'business', 'product', 'tech', 'design', 'lead', 'first', 'form']) assert.ok(choices.some((c) => c.id === askedFor(`#for-${old}`)), old);
  for (const none of ['', '#templates']) assert.equal(askedFor(none), null);
});
test('every choice names real templates, and every template has a choice', () => {
  for (const c of choices) { assert.ok(c.best.length >= 2 && c.best.every((id) => ids.includes(id)), c.id); assert.equal(new Set(c.best).size, c.best.length, c.id); }
  for (const id of ids) assert.ok(choices.some((c) => c.best.includes(id)), id);
});
test('the choice works without a script: the style sheet has a rule for each', () => {
  for (const c of choices) assert.ok(css.includes(`.g:has([value=${c.id}]:checked) .g-all>:not([data-for~=${c.id}])`), c.id);
});
test('the thirty are the ones the app has, with its names and its stories', () => {
  const inApp = read(`${app}types.ts`).match(/RESUME_FORMATS = \[([^\]]+)\]/)[1].match(/\w+/g);
  assert.deepEqual([...ids].sort(), [...inApp].sort());
  const names = marks.match(/^NAMES = \{([\s\S]*?)\}/m)[1], form = choices.find((c) => c.id === 'form').best;
  for (const id of ids) {
    const [, label, plain, told] = stories.match(new RegExp(`\\n  ${id}: \\{\\n    label: '([^']+)'[\\s\\S]*?isPlain: (true|false),\\n    stories: \\[([^\\]]+)\\]`));
    assert.ok(names.includes(`'${id}': '${label}'`), `${id} is called ${label} in the app`);
    assert.equal(PLAIN.includes(id), plain === 'true', `${id}: one column or not`);
    assert.equal(form.includes(id), plain === 'true', `${id}: offered for online forms or not`);
    assert.deepEqual(choices.filter((c) => c.id !== 'form' && c.best.includes(id)).map((c) => c.id).sort(), told.match(/\w+/g).sort(), id);
  }
});
test('the page says how many there are, and which are safe', () => {
  const page = read('../content/resume-templates.md');
  assert.equal(ids.length, 30); assert.equal(PLAIN.length, 5);
  assert.match(page, /Five of the thirty: Classic, Campus classic, Engineer, Gulf CV, and Letter and resume\./); assert.doesNotMatch(page, /fourteen/i);
});
test('every Word file opens and holds every line, in order', () => {
  for (const [file, p, id] of files) {
    const parts = unzip(readFileSync(at(`../content/files/${file}.docx`)));
    for (const name of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml']) assert.ok(parts[name]?.startsWith('<?xml'), `${file}: ${name}`);
    if (id === 'classic') assert.doesNotMatch(parts['word/document.xml'], /<w:(tbl|drawing|pict)\b/, `${file} has a table or a picture`);
    whole(parts['word/document.xml'].replaceAll('</w:p>', ' ').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '').replaceAll('&amp;', '&'), p, `${file}.docx`, id);
  }
});
test('every PDF is whole, on one page or two', () => {
  for (const [file] of files) {
    const text = readFileSync(at(`../content/files/${file}.pdf`)).toString('latin1');
    assert.ok(text.startsWith('%PDF-') && text.trimEnd().endsWith('%%EOF'), file);
    assert.ok(text.match(/\/Type \/Page\b(?!s)/g)?.length <= 2, `${file} is longer than two pages`);
  }
});
// Needs poppler (`brew install poppler`), which the checks on GitHub do not have.
test('a reader gets every line back from every PDF, in order', { skip: spawnSync('pdftotext', ['-v']).error !== undefined && 'no pdftotext here' }, () => {
  for (const [file, p, id] of files) whole(execFileSync('pdftotext', [at(`../content/files/${file}.pdf`), '-'], { encoding: 'utf8', timeout: 10_000 }), p, `${file}.pdf`, id);
});
test('the people are invented, and the words are plain', () => {
  for (const p of Object.values(people)) {
    assert.match(p.name, / Sample$/); assert.match(p.email, /@example\.com$/); assert.equal(p.phone, '98XXX XXXXX');
    for (const w of [...p.jobs.map((j) => j.company), ...p.education.map((e) => e.place)]) assert.match(w, /\b(Sample|Example)\b/);
  }
  // These two are names in the app.
  const pages = ['resume-templates', ...Object.keys(roles).map((r) => `resume/${r}`)].map((n) => read(`../content/${n}.md`)).join('\n');
  assert.doesNotMatch(pages.replaceAll('European CV', '').replaceAll('Gulf CV', '') + JSON.stringify(people), /—|\bCV\b|sign up|beat the ATS|\d+ seconds to read/i);
});
test('the built pages: each file is linked and there, each picture has its size and its words', () => {
  const out = mkdtempSync(join(tmpdir(), 'rolish-site-'));
  try {
    execFileSync('python3', [at('../build.py')], { env: { PATH: process.env.PATH, ROLISH_SITE_OUT: out, SITE_URL: 'https://example.test' }, stdio: ['ignore', 'ignore', 'inherit'] });
    const linked = new Set();
    for (const page of ['resume-templates', ...Object.keys(roles).map((r) => `resume/${r}`)]) {
      const html = readFileSync(join(out, page, 'index.html'), 'utf8');
      for (const [, path] of html.matchAll(/(?:href|src)="(\/(?:files|img\/templates)\/[^"?]+)"/g)) { assert.ok(existsSync(join(out, path)), `${page}: ${path}`); linked.add(path); }
      for (const [img] of html.matchAll(/<img(?![^>]*\/img\/logo[\w-]*\.svg)[^>]*>/g)) assert.match(img, /width="\d+" height="\d+" alt="[^"]{20,}"/, page);
      assert.doesNotMatch(html, /\sstyle=|<script>(?!)/, page);
      assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`https://example.test/${page}/`), page);
    }
    for (const kind of ['templates', 'roles']) for (const f of readdirSync(at(`../content/files/${kind}`))) assert.ok(linked.has(`/files/${kind}/${f}`) || BEFORE.some((id) => f.startsWith(`${id}.`) || f.includes(`-${id}.`)), `${f} is not linked`);
    for (const id of BEFORE) for (const end of ['pdf', 'docx']) assert.ok(existsSync(join(out, `files/templates/${id}.${end}`)), `${id}.${end} has gone`);
    const html = readFileSync(join(out, 'resume-templates/index.html'), 'utf8');
    for (const t of templates) assert.ok(html.includes(`data-id="${t.id}" data-for="${choices.filter((c) => c.best.includes(t.id)).map((c) => c.id).join(' ')}"`), t.id);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
