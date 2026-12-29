// One address stands on every page, so a visitor with a question is never left without a way to ask it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('..', import.meta.url)), SUPPORT = 'support@rolish.in';
test('every page has the support address in its footer, and the site holds no other of ours', () => {
  const out = mkdtempSync(join(tmpdir(), 'rolish-support-'));
  try {
    execFileSync('python3', [join(site, 'build.py')], { env: { PATH: process.env.PATH, SITE_URL: 'https://rolish.in', ROLISH_SITE_OUT: out }, stdio: ['ignore', 'ignore', 'inherit'] });
    const files = readdirSync(out, { recursive: true }).map(String), pages = files.filter((f) => f.endsWith('.html') && !f.startsWith('og'));
    assert.ok(pages.length > 30, `only ${pages.length} pages were built`);
    for (const f of files.filter((n) => /\.(html|css|js|mjs|txt|xml|json|svg|ics)$/.test(n))) {
      for (const [found] of readFileSync(join(out, f), 'utf8').matchAll(/[\w.+-]+@rolish\.in/gi)) assert.equal(found, SUPPORT, f);
    }
    for (const f of pages) {
      const html = readFileSync(join(out, f), 'utf8'), at = html.indexOf('<footer');
      assert.ok(html.slice(at).includes(`<a href="mailto:${SUPPORT}">${SUPPORT}</a>`), `${f} has no address in its footer`);
      assert.ok(html.slice(html.indexOf('<body'), at).split(`mailto:${SUPPORT}`).length <= 2, `${f} says the address more than once above the footer`);
    }
    assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /"contactType": ?"customer support"/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
