/**
 * Runs in the browser before anything else. Zod's faster path writes code on the fly, which our
 * security policy blocks and the browser then reports. This is the switch Zod itself reads
 * (`z.config({ jitless: true })`), set by hand so that pages without Zod need not load it.
 */
const root = globalThis as { __zod_globalConfig?: { jitless?: boolean } };
root.__zod_globalConfig = { ...root.__zod_globalConfig, jitless: true };

export {};
