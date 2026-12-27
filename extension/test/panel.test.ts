import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { PanelApi } from '../panel/api';
import { shortName, visitOf } from '../panel/visit';
import { renderManifest } from '../scripts/manifest.mjs';

const read = (file: string) => readFileSync(new URL(`../panel/${file}`, import.meta.url), 'utf8');
const ORIGIN = 'https://rolish.example';

describe('what the panel may do', () => {
  const manifest = renderManifest(read('manifest.template.json'), ORIGIN, '0.1.0');

  it('asks for exactly these permissions, and one host: Rolish', () => {
    expect([...(manifest.permissions as string[])].sort()).toEqual([
      'activeTab',
      'sidePanel',
      'storage',
    ]);
    expect(manifest.host_permissions).toEqual([`${ORIGIN}/*`]);
    expect((manifest.description as string).length).toBeLessThanOrEqual(132);
    const allowed = new Set([
      ...['manifest_version', 'name', 'short_name', 'version', 'description', 'icons', 'action'],
      ...['minimum_chrome_version', 'side_panel', 'background', 'permissions'],
      ...['host_permissions', 'content_security_policy'],
    ]);
    expect(Object.keys(manifest).filter((key) => !allowed.has(key))).toEqual([]);
  });

  it('has no code that reads a page, follows tabs or sends anything on LinkedIn', () => {
    const code = readdirSync(new URL('../panel/', import.meta.url))
      .filter((file) => file.endsWith('.ts'))
      .map((file) => read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))
      .join('\n');
    expect(code).not.toMatch(
      /chrome\.(scripting|cookies|history|webNavigation|webRequest)|tabs\.(onUpdated|onActivated|query|get|sendMessage|executeScript)/,
    );
    expect(code.match(/\bfetch\b/g)?.length).toBeGreaterThan(0);
    expect(read('panel.ts')).not.toMatch(/\bfetch\(|innerHTML/);
  });
});

describe('a click', () => {
  it('keeps the plain address of a profile', () => {
    const { profileUrl } = visitOf('https://in.linkedin.com/in/Asha-Sample/?trk=secret#about');
    expect(profileUrl).toBe('https://www.linkedin.com/in/asha-sample');
  });
  it('knows a profile by a long link from an email, and by its inner pages', () => {
    const link = `https://www.linkedin.com/in/asha/?trk=${'x'.repeat(900)}`;
    expect(visitOf(link).profileUrl).toBe('https://www.linkedin.com/in/asha');
    expect(visitOf('https://www.linkedin.com/in/asha/details/experience/').profileUrl).toBe(
      'https://www.linkedin.com/in/asha',
    );
  });
  it.each([
    'https://mail.example/in/asha',
    'https://mail.example/inbox?token=abc',
    'https://www.linkedin.com/messaging/thread/2-abc',
    'https://linkedin.com.example/in/asha',
    'chrome://settings',
    undefined,
  ])('keeps nothing of %s', (url) => {
    expect(visitOf(url, 5)).toEqual({ profileUrl: null, at: 5 });
  });
  it('shows a name written in another script', () => {
    const name = encodeURIComponent('आशा').toLowerCase();
    expect(shortName(`https://www.linkedin.com/in/${name}`)).toBe('आशा');
    expect(shortName('https://www.linkedin.com/in/50%-off')).toBe('50%-off');
  });
});

describe('talking to Rolish', () => {
  const answer = { person: null, jobs: [], companies: [] };

  it('sends the address in the body, the token in a header, and no cookies', async () => {
    const fetchFn = vi.fn(async () => Response.json(answer));
    const api = new PanelApi(ORIGIN, async () => 'token-1', fetchFn as unknown as typeof fetch);
    await api.person('https://www.linkedin.com/in/asha');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/api/panel/v1/person`);
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' });
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-1' });
    expect(init.body).toBe('{"profileUrl":"https://www.linkedin.com/in/asha"}');
  });

  it('asks nothing without a token', async () => {
    const fetchFn = vi.fn();
    const api = new PanelApi(ORIGIN, async () => null, fetchFn);
    await expect(api.person('x')).rejects.toMatchObject({ code: 'unauthorised' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    [async () => Promise.reject(new TypeError('x')), 'network'],
    [async () => new Response('<html>', { status: 502 }), 'bad_response'],
    [async () => Response.json({ person: 'x' }), 'bad_response'],
    [
      async () =>
        Response.json({ error: { code: 'not_found', message: 'Gone.' } }, { status: 404 }),
      'not_found',
    ],
  ])('turns trouble into something to say (%#)', async (respond, code) => {
    const api = new PanelApi(ORIGIN, async () => 't', respond as unknown as typeof fetch);
    await expect(api.person('x')).rejects.toMatchObject({ code });
  });
});
