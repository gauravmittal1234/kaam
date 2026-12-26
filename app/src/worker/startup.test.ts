import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCTION_ENV } from '@/test/config';

const APP_DIR = path.resolve(import.meta.dirname, '..', '..');

/** Start the real worker process with the given environment and wait for it to end. */
function startWorker(env: Record<string, string>) {
  // Only what is listed: nothing leaks in from the test run's own environment.
  const childEnv: Record<string, string | undefined> = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    ...env,
  };
  return spawnSync('npx', ['tsx', 'src/worker/main.ts'], {
    cwd: APP_DIR,
    env: childEnv as NodeJS.ProcessEnv,
    encoding: 'utf8',
    timeout: 30_000,
  });
}

describe('worker start-up', () => {
  it('refuses to start in production with development adapters, and says why', () => {
    const result = startWorker({ ...PRODUCTION_ENV, NOTIFY_ADAPTER: 'dev', LLM_ADAPTER: 'fake' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Production cannot start');
    expect(result.stderr).toContain('NOTIFY_ADAPTER');
    expect(result.stderr).toContain('LLM_ADAPTER');
    expect(result.stdout).not.toContain('worker.started');
    // A plain message for whoever is deploying, not a crash dump.
    expect(result.stderr).not.toMatch(/\n\s+at /);
    expect(result.stderr).not.toContain(PRODUCTION_ENV.AUTH_SECRET);
  }, 40_000);

  it('refuses to start when it is not told which environment it is in', () => {
    // Everything production needs, but no NODE_ENV: it would have run as development.
    const { NODE_ENV: _unset, ...rest } = PRODUCTION_ENV;
    const result = startWorker(rest);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('NODE_ENV');
    expect(result.stdout).not.toContain('worker.started');
    expect(result.stderr).not.toMatch(/\n\s+at /);
  }, 40_000);
});
