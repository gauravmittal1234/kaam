/** The panel that a person loads by hand to try it on their own Naukri. Nothing leaves this computer. */
import { chromium, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNNER_SITES } from '../panel/apply/contract';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

test('one command makes it, for app.rolish.in, and it names no site that is not ready', async () => {
  execFileSync('npm', ['run', 'build:panel:live'], { cwd: at('..'), stdio: 'pipe' });
  const DIST = at('../dist-panel-live');
  const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf8')) as {
    host_permissions: string[];
  };
  expect(manifest.host_permissions).toEqual(['https://app.rolish.in/*']);

  const folder = mkdtempSync(join(tmpdir(), 'rolish-live-'));
  const context = await chromium.launchPersistentContext(folder, {
    ...{ channel: 'chromium', headless: true, viewport: { width: 380, height: 820 } },
    args: [
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost',
    ],
  });
  // Every site is on in Rolish.
  await context.route('https://app.rolish.in/**', (route) =>
    route.fulfill({
      json: {
        ...{ waiting: [], needsYou: [], restore: null },
        sites: RUNNER_SITES.map((site) => ({
          ...{ site, isOn: true, perDay: 15, usedToday: 0, mayPress: false, stopped: null },
          updatesResume: site === 'naukri',
        })),
      },
    }),
  );
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(() =>
    chrome.storage.local.set({ account: { token: 'test-token', label: 'Meera Sample' } }),
  );
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${new URL(worker.url()).host}/panel.html`);
  await panel.getByRole('tab', { name: 'Apply' }).click();
  await expect(panel.locator('.site')).toHaveCount(1);
  await expect(panel.locator('.site')).toContainText('Naukri');
  await expect(panel.getByRole('button', { name: 'Allow Naukri in Chrome' })).toBeVisible();
  await expect(panel.locator('body')).not.toContainText(/LinkedIn|Indeed|Foundit|Company career/);
  const { APPLY_SHOTS } = process.env;
  if (APPLY_SHOTS) await panel.screenshot({ path: join(APPLY_SHOTS, 'live-build.png') });
  await context.close();
  rmSync(folder, { recursive: true, force: true });
});
