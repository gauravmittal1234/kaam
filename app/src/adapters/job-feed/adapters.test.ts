import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { JobFeedError } from '@/ports/job-feed';
import { readAshbyBoard } from './ashby';
import { readGreenhouseBoard } from './greenhouse';
import { readLeverBoard } from './lever';
import { LiveJobFeed } from './live';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(path.join(__dirname, 'fixtures', `${name}.json`), 'utf8'));

/** A fetch that records the address and answers with a fixture. */
function served(body: unknown, status = 200) {
  const urls: string[] = [];
  const fetch = async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return new Response(JSON.stringify(body), { status });
  };
  return {
    urls,
    options: { fetch: fetch as typeof globalThis.fetch, sleep: async () => undefined },
  };
}

describe('Greenhouse board', () => {
  it('asks for descriptions and pay, and normalises each posting', async () => {
    const { urls, options } = served(fixture('greenhouse'));
    const result = await readGreenhouseBoard('lanternlabs', options);
    expect(urls).toEqual([
      'https://boards-api.greenhouse.io/v1/boards/lanternlabs/jobs?content=true&pay_transparency=true',
    ]);
    expect(result.roles[0]).toEqual({
      externalId: '4970739101',
      title: 'Senior Product Manager, Checkout',
      locations: ['Bengaluru, India', 'Remote, India'],
      countryCode: null,
      isRemote: true,
      department: 'Product',
      employmentType: null,
      descriptionText:
        'About Lantern Labs:\n\nWe build checkout for small shops & kiosks.\n\nYou will\n\n• Own the checkout roadmap\n• Run pricing experiments with SQL',
      applyUrl: 'https://job-boards.greenhouse.io/lanternlabs/jobs/4970739101',
      postedAt: new Date('2026-09-14T07:49:28Z'),
      updatedAt: new Date('2026-12-16T16:10:34Z'),
      pay: { min: 3_500_000, max: 4_800_000, currency: 'INR', interval: 'year' },
    });
    expect(result.roles[1]?.pay).toEqual({
      min: 59_000,
      max: 84_000,
      currency: 'USD',
      interval: 'year',
    });
  });

  it('tolerates missing optional fields and drops postings it cannot use', async () => {
    const result = await readGreenhouseBoard('lanternlabs', served(fixture('greenhouse')).options);
    expect(result.roles.map((role) => role.title)).toEqual([
      'Senior Product Manager, Checkout',
      'Support Engineer',
      'Data Analyst',
    ]);
    // No title, and a link that is not https.
    expect(result.skipped).toBe(2);
    // They are on the board all the same: their ids are passed on.
    expect(result.skippedIds).toEqual(['4970739104', '4970739105']);
    expect(result.roles[2]).toMatchObject({
      locations: ['Pune'],
      isRemote: null,
      department: null,
      descriptionText: '',
      postedAt: null,
      updatedAt: null,
      pay: null,
    });
  });

  it('fails on a response that is not a job list, and refuses an odd board name', async () => {
    await expect(readGreenhouseBoard('x', served({ status: 404 }).options)).rejects.toMatchObject({
      kind: 'invalid_response',
    });
    await expect(
      readGreenhouseBoard('../etc', served({ jobs: [] }).options),
    ).rejects.toBeInstanceOf(JobFeedError);
  });
});

describe('Lever board', () => {
  it('normalises postings, joining the description, its lists and the closing note', async () => {
    const { urls, options } = served(fixture('lever'));
    const result = await readLeverBoard('lanternlabs', options);
    expect(urls).toEqual(['https://api.lever.co/v0/postings/lanternlabs?mode=json']);
    expect(result.roles[0]).toEqual({
      externalId: 'd2c9fa0b-b0c2-455c-97fe-36b7c1918716',
      title: 'Analyst - Sales Operations',
      locations: ['Mumbai', 'Pune'],
      countryCode: 'IN',
      isRemote: false,
      department: 'Business Development',
      employmentType: 'Full-time',
      descriptionText:
        'Lantern Labs builds checkout for small shops.\n\nWhat you will do:\n\n• Grow partner revenue\n• Report weekly\n\nWhat you bring:\n\n• 3+ years in sales operations\n\nLantern Labs is an equal opportunity employer.',
      applyUrl: 'https://jobs.lever.co/lanternlabs/d2c9fa0b-b0c2-455c-97fe-36b7c1918716',
      postedAt: new Date(1795675777902),
      updatedAt: null,
      pay: null,
    });
    expect(result.roles[1]).toMatchObject({
      isRemote: true,
      countryCode: 'US',
      employmentType: 'Contract',
      pay: { min: 80_000, max: 100_000, currency: 'USD', interval: 'year' },
    });
  });

  it('tolerates a bare posting and drops one without a title', async () => {
    const result = await readLeverBoard('lanternlabs', served(fixture('lever')).options);
    expect(result.roles).toHaveLength(3);
    expect(result.skipped).toBe(1);
    expect(result.skippedIds).toEqual(['cccc3333-b0c2-455c-97fe-36b7c1918716']);
    expect(result.roles[2]).toMatchObject({
      title: 'Office Manager',
      locations: [],
      countryCode: null,
      isRemote: null,
      department: null,
      employmentType: null,
      descriptionText: '',
      postedAt: null,
    });
  });

  it('fails on a response that is not a list', async () => {
    await expect(
      readLeverBoard('x', served({ ok: false, error: 'Document not found' }).options),
    ).rejects.toMatchObject({ kind: 'invalid_response' });
  });
});

describe('Ashby board', () => {
  it('asks for compensation and normalises listed postings', async () => {
    const { urls, options } = served(fixture('ashby'));
    const result = await readAshbyBoard('lanternlabs', options);
    expect(urls).toEqual([
      'https://api.ashbyhq.com/posting-api/job-board/lanternlabs?includeCompensation=true',
    ]);
    expect(result.roles[0]).toEqual({
      externalId: '58b2c634-febb-40fa-9ccf-bfd67aabfd63',
      title: 'Software Development Engineer',
      locations: ['Bengaluru, India', 'Hyderabad, India'],
      countryCode: null,
      isRemote: false,
      department: 'Engineering',
      employmentType: 'Full-time',
      descriptionText:
        'Who We Are\n\nLantern Labs builds checkout.\n\n• Write Go services\n• Own on-call',
      applyUrl: 'https://jobs.ashbyhq.com/lanternlabs/58b2c634-febb-40fa-9ccf-bfd67aabfd63',
      postedAt: new Date('2026-12-14T16:15:23.019Z'),
      updatedAt: null,
      pay: { min: 3_000_000, max: 4_500_000, currency: 'INR', interval: 'year' },
    });
    expect(result.roles[1]).toMatchObject({
      locations: ['United States'],
      isRemote: true,
      employmentType: 'Internship',
      pay: null,
    });
  });

  it('leaves out unlisted postings, drops unusable ones and tolerates bare ones', async () => {
    const result = await readAshbyBoard('lanternlabs', served(fixture('ashby')).options);
    expect(result.roles.map((role) => role.title)).toEqual([
      'Software Development Engineer',
      'Senior Executive Assistant',
      'Designer',
    ]);
    expect(result.skipped).toBe(1);
    // The unlisted one is not "skipped": it is off the board.
    expect(result.skippedIds).toEqual(['33333333-febb-40fa-9ccf-bfd67aabfd63']);
    expect(result.roles[2]).toMatchObject({ locations: [], isRemote: null, descriptionText: '' });
  });
});

describe('LiveJobFeed', () => {
  it('reads one board at a time of each system, with a pause between', async () => {
    const events: string[] = [];
    const active = new Map<string, number>();
    const fetch = (async (input: RequestInfo | URL) => {
      const host = new URL(String(input)).hostname;
      active.set(host, (active.get(host) ?? 0) + 1);
      expect(active.get(host)).toBe(1);
      events.push(host);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active.set(host, 0);
      return new Response(JSON.stringify(String(input).includes('lever') ? [] : { jobs: [] }));
    }) as typeof globalThis.fetch;
    const feed = new LiveJobFeed({
      fetch,
      sleep: async (ms) => void events.push(`pause ${ms}`),
      pauseMs: 300,
    });
    await Promise.all([
      feed.listRoles({ provider: 'greenhouse', boardToken: 'a' }),
      feed.listRoles({ provider: 'greenhouse', boardToken: 'b' }),
      feed.listRoles({ provider: 'lever', boardToken: 'c' }),
      feed.listRoles({ provider: 'ashby', boardToken: 'd' }),
    ]);
    // The first of each system does not wait for another system.
    expect(events.slice(0, 3).sort()).toEqual([
      'api.ashbyhq.com',
      'api.lever.co',
      'boards-api.greenhouse.io',
    ]);
    expect(events.slice(3)).toEqual(['pause 300', 'boards-api.greenhouse.io']);
  });

  it.each(['greenhouse', 'lever', 'ashby'] as const)(
    'asks %s only for what changed since its last answer',
    async (provider) => {
      const sent: (string | null)[][] = [];
      const fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        const etag = headers.get('if-none-match');
        sent.push([etag, headers.get('if-modified-since')]);
        if (etag === '"v1"') return new Response(null, { status: 304 });
        return new Response(JSON.stringify(provider === 'lever' ? [] : { jobs: [] }), {
          headers: { etag: '"v1"', 'last-modified': 'Wed, 30 Dec 2026 10:00:00 GMT' },
        });
      }) as typeof globalThis.fetch;
      const feed = new LiveJobFeed({ fetch, sleep: async () => undefined });
      const source = { provider, boardToken: 'a' };
      const { stamp } = await feed.listRoles(source);
      expect(stamp).toEqual({ etag: '"v1"', lastModified: 'Wed, 30 Dec 2026 10:00:00 GMT' });
      expect(await feed.listRoles(source, { stamp })).toMatchObject({ isUnchanged: true });
      expect(sent).toEqual([
        [null, null],
        ['"v1"', 'Wed, 30 Dec 2026 10:00:00 GMT'],
      ]);
    },
  );
});
