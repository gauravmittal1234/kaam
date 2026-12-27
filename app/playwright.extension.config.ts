import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * The real browser extension against the real app and worker: `npm run test:e2e:extension`.
 * Kept out of `npm run test:e2e` because it needs `npm install` in ../extension first.
 *
 * With LIVE_LLM=1 the same run uses the real AI and real speech (macOS `say`, `ffmpeg`),
 * and 30-second pieces instead of two-second ones, so it costs four or five calls.
 */
const live = process.env.LIVE_LLM === '1';
const servers = [base.webServer ?? []].flat();

export default defineConfig({
  ...base,
  testDir: './e2e-extension',
  timeout: live ? 240_000 : 120_000,
  // The test starts its own Chromium, with the extension in it.
  projects: [{ name: 'extension' }],
  webServer: servers.map((server) => ({
    ...server,
    env: { ...server.env, ...(live ? { LLM_ADAPTER: 'claude' } : {}) },
  })),
});
