import { LIMITS } from './contract';

declare const __KAAM_ORIGIN__: string | undefined;
declare const __CHUNK_SECONDS__: number | undefined;

/**
 * The one server this extension talks to. Fixed when the extension is built (`KAAM_ORIGIN`);
 * the same value goes into the manifest's host permission and content security policy.
 */
export const KAAM_ORIGIN: string =
  typeof __KAAM_ORIGIN__ === 'string' ? __KAAM_ORIGIN__ : 'http://localhost:3100';

/** Length of one chunk. Only the browser smoke test builds with a shorter one. */
export const CHUNK_SECONDS: number =
  typeof __CHUNK_SECONDS__ === 'number' ? __CHUNK_SECONDS__ : LIMITS.chunkSeconds;
