import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'https://app.example.test', made = [];
function build(settings) {
  const out = mkdtempSync(join(tmpdir(), 'rolish-site-')); made.push(out);
  const keep = { PATH: process.env.PATH, HOME: process.env.HOME };
  execFileSync('python3', [new URL('../build.py', import.meta.url).pathname], { env: { ...keep, ROLISH_APP_URL: APP, ROLISH_SITE_OUT: out, ...settings } });
  return (name) => readFileSync(join(out, name), 'utf8');
}
after(() => made.forEach((out) => rmSync(out, { recursive: true, force: true })));
const PAGES = ['index.html', 'hiring.html', 'insiders.html', 'pricing.html', 'trust.html', 'start.html', 'tools/resume-checker/index.html'];

test('while the switch is off no page offers an invite, and the page about testing says so', () => {
  for (const settings of [{}, { INVITE_REQUESTS_ENABLED: '' }, { INVITE_REQUESTS_ENABLED: '0' }]) {
    const read = build(settings);
    for (const name of PAGES) assert.doesNotMatch(read(name), /\/invite|Ask for an invite/, name);
    assert.match(read('start.html'), /The free tools are open to everyone/);
    assert.match(read('hiring.html'), new RegExp(`href="${APP}/sign-in\\?as=hiring"`));
  }
});
test('with it on every page leads to the form in the app, hiring to its own side, and none has a form of its own that sends', () => {
  const read = build({ INVITE_REQUESTS_ENABLED: '1' });
  for (const name of PAGES) {
    assert.match(read(name), new RegExp(`href="${APP}/invite[?"]`), name);
    assert.match(read(name), new RegExp(`href="${APP}/sign-in"`), `${name}: the invited still find the way in`);
    assert.doesNotMatch(read(name), /There is no list to join|<form[^>]+action=/, name);
  }
  assert.match(read('hiring.html'), new RegExp(`href="${APP}/invite\\?as=hiring"`));
});
test('the legal pages stay unlinked until they are approved', () => {
  for (const name of PAGES) assert.doesNotMatch(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'), /href="\/(privacy|terms|refunds|grievance)\.html"/, name);
});
test('no page shows a person who does not exist', () => {
  for (const name of [...PAGES, '404.html']) assert.doesNotMatch(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'), /\/img\/(hero|desk|talk|door|chair)|made by computer/, name);
});
