import { expect, it } from 'vitest';
import { z } from 'zod';

it('sets the switch that Zod itself reads', async () => {
  const before = z.config().jitless;
  const root = globalThis as { __zod_globalConfig?: object };
  const zodsOwn = root.__zod_globalConfig;
  // Zod keeps its settings in this very place; if it moves, the browser check would break silently.
  expect(zodsOwn).toBe(z.config());
  await import('./instrumentation-client');
  expect(root.__zod_globalConfig).toMatchObject({ jitless: true });
  root.__zod_globalConfig = zodsOwn;
  z.config({ jitless: before });
});
