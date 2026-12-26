import { describe, expect, it } from 'vitest';
import { LiveWebResearch } from './live';

/**
 * Reads one real public page. Skipped unless LIVE_WEB=1:
 *
 *   LIVE_WEB=1 npx vitest run src/adapters/web-research/live.live.test.ts
 *
 * No key is needed. One site, two pages at most, one after another. example.com is the
 * address reserved for documentation, so no company's site is touched.
 */
const live = process.env.LIVE_WEB === '1';

describe.skipIf(!live)('LiveWebResearch against a real site', () => {
  const research = new LiveWebResearch();

  it('reads a public page as plain text', async () => {
    const started = Date.now();
    const page = await research.fetchPage({
      url: 'https://example.com/',
      allowedDomain: 'example.com',
    });
    expect(page.url).toMatch(/^https:\/\/(www\.)?example\.com\//);
    expect(page.title).not.toBeNull();
    expect(page.text.length).toBeGreaterThan(20);
    expect(page.text).not.toMatch(/<\/?(p|div|script|a|span)\b/i);
    for (const link of page.links) expect(link).toMatch(/^https:\/\/([a-z0-9-]+\.)*example\.com\//);
    process.stdout.write(
      `LIVE web: ${page.text.length} chars, ${page.links.length} links, ${Date.now() - started} ms\n`,
    );
  }, 60_000);

  it('answers "not found" for a page that does not exist', async () => {
    await expect(
      research.fetchPage({
        url: 'https://example.com/rolish-research-no-such-page',
        allowedDomain: 'example.com',
      }),
    ).rejects.toMatchObject({ name: 'WebResearchError' });
  }, 60_000);
});
