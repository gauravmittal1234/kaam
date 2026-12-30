import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { PAGES } from '../e2e/pages';

/** `ROLISH_PANEL_LINKEDIN=no` as `build-panel.mjs` hands it on. The page is never looked at. */
const readerBuilt = async (readsLinkedIn: boolean) => {
  const { outputFiles } = await build({
    absWorkingDir: new URL('..', import.meta.url).pathname,
    entryPoints: ['panel/read/read.ts'],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'reader',
    define: { __READS_LINKEDIN__: String(readsLinkedIn) },
  });
  return new Function(`${outputFiles[0]?.text}; return reader.readPage`)() as (address: string) => {
    kind: string;
    job: unknown;
    person: unknown;
  };
};

describe('a panel built without LinkedIn', () => {
  it('reads nothing there, neither a job, a post nor a profile', async () => {
    const readPage = await readerBuilt(false);
    for (const { url } of [PAGES.linkedinJob, PAGES.post, PAGES.feed, PAGES.profile]) {
      expect(readPage(url)).toMatchObject({ kind: 'off', job: null, person: null });
    }
    // Any other site is read: here it fails only because there is no page in this test.
    expect(() => readPage(PAGES.naukri.url)).toThrow(/document/);
  });
  it('is not what is built unless it is asked for', async () => {
    const readPage = await readerBuilt(true);
    expect(() => readPage(PAGES.profile.url)).toThrow(/document/);
  });
});
