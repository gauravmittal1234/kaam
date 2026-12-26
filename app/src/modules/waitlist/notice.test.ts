import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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

it('is word for word what the committed website shows, version included', () => {
  const page = readFileSync(path.join(SITE, 'start.html'), 'utf8');
  const notice = renderNotice({ legalName: null, contactEmail: null });
  expect(page).toContain(`name="notice" value="${notice.version}"`);
  for (const [, words] of notice.items) expect(page).toContain(words);
  expect(page).toContain(notice.agree);
  // The box is not ticked for anyone.
  expect(/<input[^>]*name="agree"[^>]*>/.exec(page)?.[0]).not.toMatch(/checked/);
});

it('makes its version the way site/build.py does', () => {
  const { items, agree, version } = renderNotice({ legalName: null, contactEmail: null });
  const words = [...items.flat(), agree].join('\n');
  expect(version.split('.')[1]).toBe(createHash('sha256').update(words).digest('hex').slice(0, 12));
});
