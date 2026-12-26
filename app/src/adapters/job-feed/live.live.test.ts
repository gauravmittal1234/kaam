import { describe, expect, it } from 'vitest';
import type { JobFeedSource } from '@/ports/job-feed';
import { LiveJobFeed } from './live';

/**
 * Reads the real public job boards. Skipped unless LIVE_FEEDS=1:
 *
 *   LIVE_FEEDS=1 npx vitest run src/adapters/job-feed/live.live.test.ts
 *
 * No key is needed. One request per provider, one after another.
 */
const live = process.env.LIVE_FEEDS === '1';

const BOARDS: JobFeedSource[] = [
  { provider: 'greenhouse', boardToken: 'gitlab' },
  { provider: 'lever', boardToken: 'nium' },
  { provider: 'ashby', boardToken: 'sarvam' },
];

describe.skipIf(!live)('LiveJobFeed against the real boards', () => {
  const feed = new LiveJobFeed();
  it.each(BOARDS)(
    '$provider: $boardToken returns usable postings',
    async (source) => {
      const started = Date.now();
      const { roles, skipped } = await feed.listRoles(source);
      expect(roles.length).toBeGreaterThan(0);
      // The schema fits what the provider sends today: almost nothing is dropped.
      expect(skipped).toBeLessThanOrEqual(Math.ceil(roles.length * 0.02));
      for (const role of roles) {
        expect(role.externalId).not.toBe('');
        expect(role.title).not.toBe('');
        expect(role.applyUrl).toMatch(/^https:\/\//);
        expect(role.descriptionText).not.toMatch(/<\/?(p|div|script|li|ul|span)\b/i);
      }
      const withText = roles.filter((role) => role.descriptionText.length > 200).length;
      expect(withText / roles.length).toBeGreaterThan(0.9);
      process.stdout.write(
        `LIVE ${source.provider}/${source.boardToken}: ${roles.length} postings, ${skipped} skipped, ` +
          `${roles.filter((role) => role.pay).length} with pay, ` +
          `${roles.filter((role) => role.postedAt).length} with a posted date, ${Date.now() - started} ms\n`,
      );
    },
    90_000,
  );
});
