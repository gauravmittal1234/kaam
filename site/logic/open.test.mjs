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

test('anybody can start: no page speaks of an invite, both sides lead to the way in, and nothing is sent from here', () => {
  const read = build({});
  for (const name of PAGES) {
    assert.doesNotMatch(read(name), /private testing|invite-only|Ask for an invite|\/invite|waiting list|<form[^>]+action=/i, name);
    if (name !== 'insiders.html') assert.doesNotMatch(read(name), /by invit/i, name); // there, a group can be by invitation
    assert.match(read(name), new RegExp(`href="${APP}/sign-in[?"]`), name);
  }
  for (const name of ['hiring.html', 'start.html']) assert.match(read(name), new RegExp(`href="${APP}/sign-in\\?as=hiring"`), name);
  assert.match(read('pricing.html'), new RegExp(`href="${APP}/sign-in\\?next=plans"`));
  assert.match(read('pricing.html'), new RegExp(`href="${APP}/sign-in\\?as=hiring&amp;next=plans"`));
});
test('it says that Gmail cannot be connected yet, until it can', () => {
  assert.match(build({})('trust.html'), /once Google has approved/i);
  assert.doesNotMatch(build({ ROLISH_GMAIL_OPEN: '1' })('trust.html'), /once Google has approved/i);
});
test('the legal pages stay unlinked until they are approved', () => {
  for (const name of PAGES) assert.doesNotMatch(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'), /href="\/(privacy|terms|refunds|grievance)\.html"/, name);
});
test('no page shows a person who does not exist', () => {
  for (const name of [...PAGES, '404.html']) assert.doesNotMatch(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'), /\/img\/(hero|desk|talk|door|chair)|made by computer/, name);
});
