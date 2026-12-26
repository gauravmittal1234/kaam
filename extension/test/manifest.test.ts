import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkOrigin, renderManifest } from '../scripts/manifest.mjs';

const template = readFileSync(new URL('../static/manifest.template.json', import.meta.url), 'utf8');
const ORIGIN = 'https://rolish.example';
const manifest = renderManifest(template, ORIGIN, '0.1.0') as Record<string, unknown> & {
  permissions: string[];
  host_permissions: string[];
  content_security_policy: { extension_pages: string };
};

describe('manifest', () => {
  it('is Manifest V3', () => {
    expect(manifest.manifest_version).toBe(3);
  });

  it('asks for exactly these permissions and no others', () => {
    expect([...manifest.permissions].sort()).toEqual([
      'activeTab',
      'offscreen',
      'scripting',
      'storage',
      'tabCapture',
    ]);
  });

  it('may reach exactly one host: the Rolish origin', () => {
    expect(manifest.host_permissions).toEqual([`${ORIGIN}/*`]);
  });

  it('has no broad host patterns anywhere', () => {
    const text = JSON.stringify(manifest);
    for (const broad of ['<all_urls>', '*://*/*', 'http://*/*', 'https://*/*', 'file://']) {
      expect(text).not.toContain(broad);
    }
  });

  it('has no always-on content scripts, optional permissions, outside messaging or web-reachable files', () => {
    for (const key of [
      'content_scripts',
      'optional_permissions',
      'optional_host_permissions',
      'externally_connectable',
      'web_accessible_resources',
      'chrome_url_overrides',
      'declarative_net_request',
    ]) {
      expect(manifest[key]).toBeUndefined();
    }
  });

  it('lets extension pages connect only to the Rolish origin and run only their own scripts', () => {
    const csp = Object.fromEntries(
      manifest.content_security_policy.extension_pages.split(';').map((part) => {
        const [name, ...values] = part.trim().split(/\s+/);
        return [name, values.join(' ')];
      }),
    );
    expect(csp['connect-src']).toBe(ORIGIN);
    expect(csp['script-src']).toBe("'self'");
    expect(csp['default-src']).toBe("'self'");
    expect(csp['style-src']).toBe("'self'");
    expect(csp['font-src']).toBe("'self'");
    expect(manifest.content_security_policy.extension_pages).not.toMatch(
      /unsafe|https?:\/\/(?!rolish\.example)/,
    );
  });

  it('opens a popup when clicked and has no keyboard command or other trigger that could start capture', () => {
    expect((manifest.action as { default_popup: string }).default_popup).toBe('popup.html');
    expect(manifest.commands).toBeUndefined();
  });

  it('says where the sound goes, within the length Chrome allows', () => {
    const { description } = manifest as unknown as { description: string };
    expect(description.length).toBeLessThanOrEqual(132);
    expect(description).toContain('sent to Rolish');
    expect(description).not.toContain('on your own computer');
  });

  it('leaves no placeholder behind', () => {
    expect(JSON.stringify(manifest)).not.toContain('__');
  });
});

describe('build origin', () => {
  it('accepts https origins and local development origins', () => {
    expect(checkOrigin('https://rolish.example')).toBe('https://rolish.example');
    expect(checkOrigin('http://localhost:3100')).toBe('http://localhost:3100');
    expect(checkOrigin('http://127.0.0.1:3987')).toBe('http://127.0.0.1:3987');
  });
  it.each([
    'http://rolish.example',
    'https://rolish.example/app',
    'https://*.example',
    '*',
    'https://rolish.example/*',
    '',
  ])('refuses %j', (origin) => {
    expect(() => checkOrigin(origin)).toThrow();
  });
});
