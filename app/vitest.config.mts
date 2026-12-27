import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { TEST_WORKERS } from './src/test/worker-databases';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      // The notetaker tests run the extension's own client (../extension/src). It must find
      // Zod even where only this app's packages are installed, as in CI.
      zod: path.resolve(import.meta.dirname, 'node_modules/zod'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    globalSetup: ['src/test/global-setup.ts'],
    setupFiles: ['src/test/setup.ts'],
    // Files run side by side; each worker has its own database (src/test/worker-databases.ts).
    pool: 'forks',
    maxWorkers: TEST_WORKERS,
    // The largest tests need about 5 seconds here and more on GitHub's slower machines.
    testTimeout: 20_000,
    hookTimeout: 30_000,
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
