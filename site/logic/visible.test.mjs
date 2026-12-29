// A class that hides small extras on a phone once hid a whole page, because another page used the same name.
// This builds the site, takes every rule in site.css, and in the page's own styles, that hides something on a phone, and reads each page as a phone shows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('..', import.meta.url));
const VOID = new Set(['img', 'input', 'br', 'source', 'meta', 'link', 'hr', 'path', 'circle', 'rect']);

/** The selectors that hide something at 390 wide: outside @media, or inside one that holds there. */
export function hidden(css, width = 390) {
  const out = [], text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const read = (part) => {
    for (let i = 0; i < part.length;) {
      const open = part.indexOf('{', i); if (open < 0) return;
      let end = open + 1; for (let deep = 1; deep && end < part.length; end++) deep += part[end] === '{' ? 1 : part[end] === '}' ? -1 : 0;
      const head = part.slice(i, open).trim(), body = part.slice(open + 1, end - 1); i = end;
      if (head.startsWith('@media')) {
        const max = head.match(/max-width:(\d+)px/), min = head.match(/min-width:(\d+)px/);
        if (!/print|prefers/.test(head) && (!max || width <= +max[1]) && (!min || width >= +min[1])) read(body);
      } else if (!head.startsWith('@') && /(display:none|(?<!backface-)visibility:hidden)/.test(body)) out.push(...head.split(/,(?![^(]*\))/).map((s) => s.trim()));
    }
  };
  read(text);
  // Only plain ones: tag, .class and #id, with a space or > between. The rest depend on a state, or on a neighbour.
  return out.filter((s) => !/[:~+[*]/.test(s)).map((s) => s.replace(/\s*>\s*/g, ' ').split(/\s+/));
}
const fits = (one, e) => { const tag = one.match(/^[a-z][\w-]*/i)?.[0]; return (!tag || tag === e.tag) && [...one.matchAll(/([.#])([\w-]+)/g)].every(([, k, v]) => (k === '.' ? e.classes.includes(v) : e.id === v)); };
const matches = (rule, line) => { if (!fits(rule.at(-1), line.at(-1))) return false; let k = rule.length - 2; for (let i = line.length - 2; i >= 0 && k >= 0; i--) if (fits(rule[k], line[i])) k--; return k < 0; };

/** The words of <main> and its headings, and which of them a phone hides. */
export function read(html, rules) {
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>') + 7), line = [], found = { all: 0, seen: 0, lost: [] }, shown = new Set();
  for (const [, tag, words] of main.matchAll(/(<[^>]+>)|([^<]+)/g)) {
    if (words) {
      const n = words.split(/\s+/).filter(Boolean).length, isHidden = line.some((e) => e.isHidden);
      found.all += n; if (!isHidden) { found.seen += n; shown.add(words.trim()); }
      if (n && isHidden && line.some((e) => ['h1', 'h2', 'table'].includes(e.tag))) found.lost.push(words.trim());
    } else if (tag.startsWith('</')) { const at = line.findLastIndex((e) => e.tag === tag.slice(2, -1).trim()); if (at >= 0) line.length = at; }
    else if (!tag.startsWith('<!')) {
      const name = tag.match(/^<([\w-]+)/)[1]; if (VOID.has(name) || tag.endsWith('/>')) continue;
      const e = { tag: name, classes: (tag.match(/\bclass="?([^">]*)/)?.[1] ?? '').split(' '), id: tag.match(/\bid="([^"]*)"/)?.[1] };
      line.push(e); e.isHidden = /\shidden[\s>]/.test(tag) || rules.some((r) => matches(r, line));
    }
  }
  // A cell a phone hides may stand again in a part of the row that opens.
  found.lost = found.lost.filter((words) => !shown.has(words) && !shown.has(`Runs on: ${words}`));
  return found;
}

test('the check sees a page that is hidden', () => {
  const rules = hidden('@media (max-width:700px){.wrap{padding:0}.wide,.x .y{display:none!important}}@media (min-width:901px){.b{display:none}}');
  assert.deepEqual(rules, [['.wide'], ['.x', '.y']]);
  const got = read('<main id="main"><h1>One two</h1><div class="wrap prose wide"><h2>Three</h2><p class="b">four</p></div></main>', rules);
  assert.deepEqual(got, { all: 4, seen: 2, lost: ['Three'] });
});
test('every page keeps its headings, its tables and its words on a phone', () => {
  const out = mkdtempSync(join(tmpdir(), 'rolish-site-'));
  try {
    execFileSync('python3', [join(site, 'build.py')], { env: { PATH: process.env.PATH, ROLISH_SITE_OUT: out }, stdio: ['ignore', 'ignore', 'inherit'] });
    const rules = hidden(readFileSync(join(out, 'site.css'), 'utf8'));
    assert.ok(rules.length > 3, 'no rule was read from site.css');
    const pages = readdirSync(out, { recursive: true }).filter((f) => f.endsWith('.html'));
    assert.ok(pages.length > 30, `only ${pages.length} pages were built`);
    for (const f of pages) {
      const html = readFileSync(join(out, f), 'utf8'), own = [...html.matchAll(/href="\/(parts\/[\w-]+\.css)/g)].flatMap(([, at]) => hidden(readFileSync(join(out, at), 'utf8')));
      const { all, seen, lost } = read(html, [...rules, ...own]);
      assert.deepEqual(lost, [], `${f} hides a heading or a table on a phone`);
      assert.ok(seen >= all * 0.8, `${f} shows ${seen} of its ${all} words on a phone`);
    }
  } finally { rmSync(out, { recursive: true, force: true }); }
});
