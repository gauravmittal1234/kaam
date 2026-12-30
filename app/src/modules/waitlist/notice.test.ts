import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { renderNotice } from './notice';

const SITE = path.resolve(process.cwd(), '../site');

it('names the company and the contact, and changes its version when any word changes', () => {
  const named = renderNotice({
    legalName: 'Example Labs (fictional)',
    contactEmail: 'a@b.example',
  });
  const text = JSON.stringify(named);
  expect(text).toContain('Example Labs (fictional)');
  expect(text).toContain('a@b.example');
  expect(text).not.toMatch(/[{}]\w+[{}]/);
  const other = renderNotice({ legalName: 'Other (fictional)', contactEmail: 'a@b.example' });
  expect(other.version).not.toBe(named.version);
  expect(named.version).toMatch(/^draft-\d{4}-\d\d-\d\d\.[0-9a-f]{12}$/);
});

it('says plainly what is missing until the founder gives it', () => {
  expect(JSON.stringify(renderNotice({ legalName: null, contactEmail: null }))).toMatch(
    /company’s legal name: not set.*contact address: not set/,
  );
});

/** The site as build.py writes it with these settings, in a folder of its own. */
function build(settings: Record<string, string>): string {
  const out = mkdtempSync(path.join(tmpdir(), 'rolish-site-'));
  execFileSync('python3', [path.join(SITE, 'build.py')], {
    env: { PATH: process.env.PATH, NODE_ENV: 'test', ROLISH_SITE_OUT: out, ...settings },
    stdio: 'pipe',
  });
  return out;
}

const NAMES = {
  COMPANY_LEGAL_NAME: 'Example Labs (fictional)',
  PRIVACY_CONTACT_EMAIL: 'a@b.example',
};

it('is word for word what the website shows beside its form, version included', () => {
  const out = build({ ...NAMES, ROLISH_SIGNUPS: 'open' });
  const page = readFileSync(path.join(out, 'start.html'), 'utf8');
  rmSync(out, { recursive: true });
  const notice = renderNotice({
    legalName: NAMES.COMPANY_LEGAL_NAME,
    contactEmail: NAMES.PRIVACY_CONTACT_EMAIL,
  });
  expect(page).toContain(`name="notice" value="${notice.version}"`);
  for (const [, words] of notice.items) expect(page).toContain(words);
  expect(page).toContain(notice.agree);
  // The box is not ticked for anyone.
  expect(/<input[^>]*name="agree"[^>]*>/.exec(page)?.[0]).not.toMatch(/checked/);
});

it('never builds a site with a form while a legal setting is missing or the notice is a draft', () => {
  expect(() => build({ ROLISH_SIGNUPS: 'open' })).toThrow(/COMPANY_LEGAL_NAME/);
  expect(() =>
    build({
      ...NAMES,
      ROLISH_SIGNUPS: 'open',
      ROLISH_APP_URL: 'https://app.example',
      SITE_URL: 'https://www.example',
    }),
  ).toThrow(/still a draft/);
});

it('leaves the form off the committed site, and shows no gap on any page', () => {
  for (const name of readdirSync(SITE).filter((file) => file.endsWith('.html'))) {
    const page = readFileSync(path.join(SITE, name), 'utf8');
    // The free tools have forms that stay in the browser. One with an address sends something.
    expect(page, name).not.toMatch(/<form[^>]*\saction=|not set/);
    expect(page.replace(/<(script|style)\b.*?<\/\1>/gs, ''), name).not.toMatch(/>[^<]*\[[A-Za-z]/);
  }
});

it('makes its version the way site/build.py does', () => {
  const { items, agree, version } = renderNotice({ legalName: null, contactEmail: null });
  const words = [...items.flat(), agree].join('\n');
  expect(version.split('.')[1]).toBe(createHash('sha256').update(words).digest('hex').slice(0, 12));
});
