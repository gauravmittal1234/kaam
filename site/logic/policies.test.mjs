// What is published of the legal pages, for each value of ROLISH_POLICIES.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('..', import.meta.url)), PAGES = ['privacy', 'terms', 'refunds', 'grievance'];
// An address that is not this machine: there, nothing legal is built unless it is asked for.
const BASE = { PATH: process.env.PATH, SITE_URL: 'https://example.test', ROLISH_APP_URL: 'https://app.example.test' };
function built(env, look) {
  const out = mkdtempSync(join(tmpdir(), 'rolish-policies-'));
  try {
    execFileSync('python3', [join(site, 'build.py')], { env: { ...BASE, ...env, ROLISH_SITE_OUT: out }, stdio: ['ignore', 'ignore', 'inherit'] });
    look({ has: (n) => existsSync(join(out, n)), read: (n) => readFileSync(join(out, n), 'utf8'), pages: readdirSync(out, { recursive: true }).map(String).filter((f) => f.endsWith('.html')) });
  } finally { rmSync(out, { recursive: true, force: true }); }
}
const words = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

test('nothing asked for: no legal page, and no link to one', () => built({}, ({ has, read, pages }) => {
  for (const n of PAGES) assert.ok(!has(`${n}.html`), n);
  for (const f of pages) assert.doesNotMatch(read(f), /href="\/(privacy|terms|refunds|grievance)\.html"/, f);
}));

test('private: the privacy and terms pages, linked from every page, with the support address', () =>
  // A name that is set for another reason must not come out here.
  built({ ROLISH_POLICIES: 'private', COMPANY_LEGAL_NAME: 'Nobody Example', COMPANY_ADDRESS: '1 Example Road', PRIVACY_CONTACT_EMAIL: 'other@example.com' }, ({ has, read, pages }) => {
    assert.deepEqual(PAGES.filter((n) => has(`${n}.html`)), ['privacy', 'terms']);
    for (const f of pages) { const html = read(f); assert.ok(html.slice(html.indexOf('<footer')).includes('href="/privacy.html"') && html.includes('href="/terms.html"'), f); assert.doesNotMatch(html, /href="\/?(refunds|grievance)\.html"/, f); }
    const html = read('privacy.html'), said = words(html.slice(html.indexOf('<main'), html.indexOf('<footer')));
    assert.match(html, /<a class="mail-to" href="mailto:support@rolish\.in">/); assert.match(said, /write to support@rolish\.in/i);
    assert.doesNotMatch(said, /Nobody Example|Example Road|other@example\.com|\[\[|\]\]|\{\w+\}|is run by|grievance page|not registered/i);
    assert.doesNotMatch(words(read('terms.html').replace(/<footer[\s\S]*/, '')), /Nobody Example|Example Road|other@example\.com|\[\[|\]\]|\{\w+\}|is run by|grievance page|not registered|private testing/i);
    assert.match(read('sitemap.xml'), /https:\/\/example\.test\/privacy\.html/); assert.doesNotMatch(html, /noindex/);
  }));

test('private needs no setting, on this machine as well', () => built({ ROLISH_POLICIES: 'private', SITE_URL: '', ROLISH_APP_URL: '' }, ({ has }) =>
  assert.deepEqual(PAGES.filter((n) => has(`${n}.html`)), ['privacy', 'terms'])));

const FULL = { ROLISH_POLICIES: 'final', COMPANY_LEGAL_NAME: 'Rolish Example', COMPANY_ADDRESS: '1 Example Road, Pune', COMPANY_REGISTRATION: 'EXAMPLE1', PRIVACY_CONTACT_EMAIL: 'privacy@example.com', GRIEVANCE_OFFICER: 'Asha Example', GRIEVANCE_DESIGNATION: 'Grievance Officer', PRIVACY_ANSWER_DAYS: '30' };
test('final: all four, with who runs Rolish and the complaints page', () => built(FULL, ({ has, read }) => {
  for (const n of PAGES) { assert.ok(has(`${n}.html`), n); assert.ok(read('index.html').includes(`href="/${n}.html"`), n); }
  const said = words(read('privacy.html'));
  assert.match(said, /Rolish Example/); assert.match(said, /privacy@example\.com/); assert.match(read('privacy.html'), /href="\/grievance\.html"/);
}));
test('final still stops while a setting is missing, and a value nobody knows stops too', () => {
  const run = (env) => spawnSync('python3', [join(site, 'build.py')], { env: { ...BASE, ...env, ROLISH_SITE_OUT: join(tmpdir(), 'rolish-never-made') }, encoding: 'utf8' });
  for (const key of Object.keys(FULL).filter((k) => k !== 'ROLISH_POLICIES')) { const r = run({ ...FULL, [key]: '' }); assert.notEqual(r.status, 0, key); assert.match(r.stderr, /needs:/, key); }
  assert.match(run({ ROLISH_POLICIES: 'finale' }).stderr, /"final", "private" or not set/);
});
