import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PanelApi } from '../panel/api';
import { APPLY_SITES } from '../panel/apply/sites';
import { indiaDay, writeDay } from '../panel/parts';
import { JOB_HOSTS, jobFromPost } from '../panel/read/rules';
import { cleanCode } from '../panel/screen-start';
import { missingIn, relationOf } from '../panel/state';
import { readTab, visitKey } from '../panel/visit';
import { renderManifest } from '../scripts/manifest.mjs';

const read = (file: string) => readFileSync(new URL(`../panel/${file}`, import.meta.url), 'utf8');
const ORIGIN = 'https://rolish.example';

describe('what the panel may do', () => {
  const manifest = renderManifest(read('manifest.template.json'), ORIGIN, '0.1.0');

  it('asks for exactly these permissions, and one host: Rolish', () => {
    expect([...(manifest.permissions as string[])].sort()).toEqual([
      'activeTab',
      // Wakes the runner once a minute while a site is on. Chrome shows no warning for it.
      'alarms',
      'scripting',
      'sidePanel',
      'storage',
    ]);
    expect(manifest.host_permissions).toEqual([`${ORIGIN}/*`]);
    // Asked for in the panel, once. Each is a job site by name, never every site.
    expect(manifest.optional_host_permissions).toEqual(
      JOB_HOSTS.map((host) => `https://*.${host}/*`),
    );
    expect((manifest.description as string).length).toBeLessThanOrEqual(132);
    const allowed = new Set([
      ...['manifest_version', 'name', 'short_name', 'version', 'description', 'icons', 'action'],
      ...['minimum_chrome_version', 'side_panel', 'commands', 'background', 'permissions'],
      ...['host_permissions', 'optional_host_permissions', 'content_security_policy'],
    ]);
    expect(Object.keys(manifest).filter((key) => !allowed.has(key))).toEqual([]);
  });

  const code = (folder: string) =>
    readdirSync(new URL(`../panel/${folder}`, import.meta.url))
      .filter((file) => file.endsWith('.ts'))
      .map((file) => read(`${folder}${file}`).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))
      .join('\n');

  it('reads a page in one place, on a click, and never where a person has been', () => {
    const all = code('');
    expect(all.match(/executeScript/g)).toHaveLength(1);
    // From the icon, and from "Read this one" in the panel.
    expect(all.match(/\breadTab\(/g)).toHaveLength(3);
    expect(read('service-worker.ts').match(/addListener/g)).toHaveLength(1);
    expect(all).not.toMatch(
      /chrome\.(cookies|history|webNavigation|webRequest|alarms|debugger)|tabs\.(sendMessage|captureVisibleTab)|\.url\b.*chrome\.tabs|innerHTML/,
    );
    expect(read('panel.ts')).not.toMatch(/\bfetch\(/);
  });

  it('only looks at a page: it changes, clicks, opens, stores and sends nothing there', () => {
    const inPage = `${code('read/')}\n${read('page.ts')}`;
    expect(inPage).not.toMatch(
      /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|chrome\.|\.click\(|\.submit\(|dispatchEvent|(?<!searchParams)\.append\(|appendChild|\.remove\(|setAttribute|insertBefore|innerHTML|localStorage|sessionStorage|document\.cookie|location\.(assign|replace)|\.value\s*=[^=]/,
    );
  });
});

describe('what applying may do', () => {
  const folder = (name: string) =>
    readdirSync(new URL(`../panel/${name}`, import.meta.url))
      .filter((file) => file.endsWith('.ts'))
      .map((file) => read(`${name}${file}`).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))
      .join('\n');
  const all = folder('apply/') + folder('apply/recipes/');

  it('asks Chrome for one site at a time, each on the list of job sites', () => {
    const { optional_host_permissions: optional } = renderManifest(
      read('manifest.template.json'),
      ORIGIN,
      '0.1.0',
    );
    for (const { origins } of Object.values(APPLY_SITES)) {
      for (const origin of origins) expect(optional).toContain(origin);
    }
    expect(read('panel.ts').match(/permissions\s*\.request/g)).toHaveLength(1);
  });

  it('hides nothing, solves nothing and reads no cookie or password', () => {
    expect(all).not.toMatch(
      /document\.cookie|chrome\.(cookies|debugger|webRequest|declarativeNetRequest|proxy)|localStorage|sessionStorage|navigator\.(webdriver|userAgent)|userAgent|Math\.random|innerHTML|XMLHttpRequest|sendBeacon|WebSocket|MouseEvent\('mouse(move|over|enter)/,
    );
    // The page script never asks the network for anything.
    expect(folder('apply/recipes/') + read('apply/page.ts')).not.toMatch(/\bfetch\b/);
    expect(all).not.toMatch(/type=password\][^;]*value/);
  });

  it('presses the last button in one place', () => {
    expect(all.match(/\bbutton\.click\(\)/g)).toHaveLength(3);
    // On to the next step, over to the company's page, and the last press.
    expect(read('apply/page.ts').match(/\w+\.click\(\)/g)).toEqual([
      ...['onward.click()', 'link.click()', 'button.click()'],
    ]);
    // Where the person applies themselves, nothing is pressed or sent for them.
    expect(read('apply/help.ts')).not.toMatch(/click\(|submit\(|requestSubmit|dispatchEvent/);
    expect(read('apply/page.ts')).toMatch(/hasPressed = true;\s+button\.click\(\);/);
  });
});

it('shows the account menu above the tabs, which stand after it on the page', () => {
  expect(read('panel.css')).toMatch(/\.menu \{[^}]*z-index: 1;/);
});

describe('one click', () => {
  const session: Record<string, unknown> = {};
  const executeScript = vi.fn();
  beforeEach(() => {
    executeScript.mockReset();
    vi.stubGlobal('chrome', {
      storage: { session: { set: async (items: object) => void Object.assign(session, items) } },
      scripting: { executeScript },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads that one tab, its top page only, and keeps it for its own window', async () => {
    const reading = { kind: 'unknown', site: 'x', url: '', job: null, person: null };
    executeScript.mockResolvedValue([{ result: reading }]);
    await readTab(3, 41);
    expect(executeScript.mock.calls).toEqual([[{ target: { tabId: 41 }, files: ['page.js'] }]]);
    expect(session[visitKey(3)]).toMatchObject({ tabId: 41, status: 'done', reading });
  });
  it('says so when Chrome does not allow it', async () => {
    executeScript.mockRejectedValue(new Error('Cannot access contents of the page.'));
    expect(await readTab(3, 41)).toMatchObject({ status: 'blocked', reading: null });
  });
});

describe('small rules of the screens', () => {
  it('takes a code however it was pasted', () => {
    expect(cleanCode(' abcd-efgh\n')).toBe('ABCDEFGH');
    expect(cleanCode('ABCDEFGHJK')).toBe('ABCDEFGH');
  });
  it.each([
    ['Talent Partner', 'recruiter'],
    ['HR Business Partner', 'recruiter'],
    ['Co-founder and CTO', 'founder'],
    ['Head of Product', 'hiring_manager'],
    ['Threat Researcher', 'hiring_manager'],
    ['', 'hiring_manager'],
  ])('guesses who "%s" is', (title, relation) => expect(relationOf(title)).toBe(relation));
  it('knows what a job cannot be saved without', () => {
    const job = jobFromPost({ text: 'Hiring!', headline: '', link: '', url: '', site: 'LinkedIn' });
    expect(missingIn(job)).toEqual(['title', 'company', 'description']);
  });
  it('counts days as they are in India', () => {
    // Half past eight in the evening in London is the next day in India.
    const evening = Date.parse('2026-12-30T20:30:00Z');
    expect(indiaDay(0, evening)).toBe('2026-12-31');
    expect(indiaDay(3, evening)).toBe('2027-01-03');
    expect(writeDay('2026-12-31')).toBe('31 December');
  });
});

describe('talking to Rolish', () => {
  const answer = { person: null, on: [], here: [], others: [] };

  it('sends the address in the body, the token in a header, and no cookies', async () => {
    const fetchFn = vi.fn(async () => Response.json(answer));
    const api = new PanelApi(ORIGIN, async () => 'token-1', fetchFn as unknown as typeof fetch);
    await api.person('https://www.linkedin.com/in/asha', 'Brindlecart');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/api/panel/v1/person`);
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' });
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-1' });
    expect(init.body).toBe(
      '{"profileUrl":"https://www.linkedin.com/in/asha","company":"Brindlecart"}',
    );
  });

  it('asks nothing without a token', async () => {
    const fetchFn = vi.fn();
    const api = new PanelApi(ORIGIN, async () => null, fetchFn);
    await expect(api.person('x', '')).rejects.toMatchObject({ code: 'unauthorised' });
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
    await expect(api.person('x', '')).rejects.toMatchObject({ code });
  });
});
