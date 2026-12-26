import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG_NAMES, getConfig, loadConfig, resetConfig } from '@/lib/config';
import { PRODUCTION_ENV } from './config';
import { childEnv } from './child-env';

/**
 * An ordinary test run must not see the real settings of whoever runs it: it would pass
 * here and fail in CI, or use a real key. No assertion may print a value, so each compares
 * names or booleans.
 */

const APP_DIR = path.resolve(import.meta.dirname, '..', '..');
/** A project folder with settings files that hold a made-up key and a bad value. */
let project: string;
const cwd = () => path.join(project, 'app');

beforeAll(() => {
  project = mkdtempSync(path.join(os.tmpdir(), 'rolish-env-'));
  mkdirSync(cwd());
  writeFileSync(path.join(project, '.env'), 'GEMINI_API_KEY=made-up-key\n');
  writeFileSync(path.join(cwd(), '.env.local'), 'LLM_ADAPTER=nonsense\n');
});
afterAll(() => rmSync(project, { recursive: true, force: true }));

describe('an ordinary test run', () => {
  it('has no setting but the test database and what a test sets itself', () => {
    const allowed = ['NODE_ENV', 'TEST_DATABASE_URL'];
    const set = CONFIG_NAMES.filter((name) => process.env[name] !== undefined);
    expect(set.filter((name) => !allowed.includes(name))).toEqual([]);
  });

  it('sees no real key', () => {
    resetConfig();
    const config = getConfig();
    const has = {
      gemini: Boolean(config.geminiApiKey),
      google: Boolean(config.google),
      webhook: Boolean(config.notifyWebhook),
    };
    expect(has).toEqual({ gemini: false, google: false, webhook: false });
  });

  it('does not read the settings files, which are read otherwise', () => {
    expect(() => loadConfig({ env: {}, cwd: cwd() })).toThrow(/LLM_ADAPTER/);
    expect(Boolean(loadConfig({ cwd: cwd() }).geminiApiKey)).toBe(false);
  });

  it('nor does a program that a test starts', () => {
    const start = (env: Record<string, string | undefined>) =>
      spawnSync(
        path.join(APP_DIR, 'node_modules/.bin/tsx'),
        [path.join(APP_DIR, 'src/worker/main.ts')],
        {
          cwd: cwd(),
          env: { ...env, TSX_TSCONFIG_PATH: path.join(APP_DIR, 'tsconfig.json') } as never,
          encoding: 'utf8',
          timeout: 30_000,
        },
      ).stderr;
    // A production process with a development mailbox stops at once, whatever it has read.
    const env = childEnv({ ...PRODUCTION_ENV, NOTIFY_ADAPTER: 'dev' });
    expect(start({ ...env, ENV_FILES: undefined })).toContain('LLM_ADAPTER');
    const stderr = start(env);
    expect(stderr).toContain('Production cannot start');
    expect(stderr).not.toContain('LLM_ADAPTER');
  }, 70_000);
});
