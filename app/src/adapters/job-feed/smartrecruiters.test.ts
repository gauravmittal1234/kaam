import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LiveJobFeed } from './live';
import { readSmartRecruitersBoard } from './smartrecruiters';

/** Everything here talks to a made-up board. SmartRecruiters itself is never asked. */
interface Item {
  id: string;
  name: string | null;
  [more: string]: unknown;
}
const LIST = JSON.parse(
  readFileSync(path.join(__dirname, 'fixtures', 'smartrecruiters-list.json'), 'utf8'),
) as { content: Item[] };

const detailOf = (item: Item) => ({
  ...item,
  postingUrl: `https://jobs.smartrecruiters.com/LanternLabs/${item.id}-slug`,
  jobAd: {
    sections: {
      companyDescription: { title: 'About us', text: '<p>We sell lamps.</p>' },
      jobDescription: { title: 'The job', text: '<ul><li>Run the store</li></ul>' },
      qualifications: { title: 'Qualifications', text: '' },
    },
  },
});
const many = (count: number): Item[] =>
  Array.from({ length: count }, (_, i) => ({ id: `j${i}`, name: `Sales Advisor ${i}` }));

/** A board of these postings. `odd` answers in place of it when it returns something. */
function board(items: Item[], odd: (url: URL) => Response | null = () => null) {
  const asked: string[] = [];
  const pauses: number[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push(url.pathname.split('/postings')[1] + url.search);
    const other = odd(url);
    if (other) return other;
    const id = url.pathname.split('/postings/')[1];
    if (id) return Response.json(detailOf(items.find((item) => item.id === id) as Item));
    if (new Headers(init?.headers).get('if-none-match') === 'W/"1"') {
      return new Response(null, { status: 304 });
    }
    const offset = Number(url.searchParams.get('offset'));
    return Response.json(
      { totalFound: items.length, content: items.slice(offset, offset + 100) },
      { headers: { etag: 'W/"1"' } },
    );
  }) as typeof globalThis.fetch;
  return { asked, pauses, options: { fetch, sleep: async (ms: number) => void pauses.push(ms) } };
}
const details = (asked: string[]) => asked.filter((each) => each.startsWith('/'));
const knownFrom = (roles: { externalId: string; listHash?: string }[]) =>
  new Map(roles.map((role) => [role.externalId, role.listHash as string]));

describe('SmartRecruiters board', () => {
  it('asks for jobs in India, then for the text of each, and normalises it', async () => {
    const { asked, options, pauses } = board(LIST.content);
    const result = await readSmartRecruitersBoard('LanternLabs', options);
    expect(asked).toEqual([
      '?country=in&limit=100&offset=0',
      '/744000100000001',
      '/744000100000002',
    ]);
    expect(pauses).toEqual([1000, 1000]);
    expect(result.roles[0]).toEqual({
      externalId: '744000100000001',
      title: 'Store Manager',
      locations: ['Pune, India'],
      countryCode: 'IN',
      isRemote: false,
      department: 'Sales',
      employmentType: 'Full-time',
      descriptionText: expect.stringMatching(
        /About us[\s\S]*We sell lamps\.[\s\S]*• Run the store/,
      ),
      applyUrl: 'https://jobs.smartrecruiters.com/LanternLabs/744000100000001-slug',
      postedAt: new Date('2026-12-30T12:45:51.710Z'),
      updatedAt: null,
      pay: null,
      listHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    // One without a name is counted, and is not taken for gone.
    expect(result).toMatchObject({ skipped: 1, skippedIds: ['744000100000003'] });
  });

  it('does not fetch what it has read before, unless the list says something else', async () => {
    const items = many(3);
    const first = await readSmartRecruitersBoard('a', board(items).options);
    const again = board([items[0]!, { ...items[1]!, name: 'Store Manager' }, items[2]!]);
    const result = await readSmartRecruitersBoard('a', {
      ...again.options,
      known: knownFrom(first.roles),
    });
    expect(details(again.asked)).toEqual(['/j1']);
    expect(result.unchangedIds).toEqual(['j0', 'j2']);
    expect(result.roles.map((role) => role.title)).toEqual(['Store Manager']);
  });

  it('reads every page, and skips a board of one page that did not change', async () => {
    const long = board(many(230));
    const result = await readSmartRecruitersBoard('a', { ...long.options, maxDetails: 0 });
    expect(long.asked).toHaveLength(3);
    expect(result.pendingIds).toHaveLength(230);
    // The stamp of the first page says nothing about the other two.
    expect(result.stamp).toBeUndefined();

    const short = board(many(2));
    const { stamp } = await readSmartRecruitersBoard('a', short.options);
    expect(stamp).toEqual({ etag: 'W/"1"', lastModified: null });
    const before = short.asked.length;
    expect(await readSmartRecruitersBoard('a', { ...short.options, stamp })).toMatchObject({
      isUnchanged: true,
    });
    expect(short.asked).toHaveLength(before + 1);
  });

  it('takes the newest first and leaves the rest for the next go', async () => {
    const result = await readSmartRecruitersBoard('a', {
      ...board(many(5)).options,
      maxDetails: 2,
    });
    expect(result.roles.map((role) => role.externalId)).toEqual(['j0', 'j1']);
    expect(result).toMatchObject({ pendingIds: ['j2', 'j3', 'j4'], isCutShort: false });
    expect(result.stamp).toBeUndefined();
  });

  it('keeps what it read when the board says "too many requests" half way', async () => {
    const { options, asked } = board(many(5), (url) =>
      url.pathname.endsWith('/j2') ? new Response('', { status: 429 }) : null,
    );
    const result = await readSmartRecruitersBoard('a', options);
    expect(result.roles).toHaveLength(2);
    expect(result).toMatchObject({ pendingIds: ['j2', 'j3', 'j4'], isCutShort: true });
    expect(details(asked).some((each) => each === '/j3')).toBe(false);
  });

  it('fails as a whole when a page of the list cannot be read', async () => {
    const { options } = board(many(150), (url) =>
      url.searchParams.get('offset') === '100' ? new Response('', { status: 500 }) : null,
    );
    await expect(readSmartRecruitersBoard('a', options)).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });

  it('says so when the list ends before the number it gave', async () => {
    const { options } = board([], () =>
      Response.json({ totalFound: 9, content: many(3).slice(3) }),
    );
    expect(await readSmartRecruitersBoard('a', options)).toMatchObject({ isIncomplete: true });
  });

  it('gives up after a few postings of another shape, and refuses a list of another shape', async () => {
    const changed = board(many(20), (url) =>
      url.pathname.includes('/postings/') ? Response.json({ id: 'x', text: 'new shape' }) : null,
    );
    const result = await readSmartRecruitersBoard('a', changed.options);
    expect(details(changed.asked)).toHaveLength(5);
    expect(result).toMatchObject({ roles: [], skipped: 5, isCutShort: true });
    expect(result.pendingIds).toHaveLength(15);
    const list = board([], () => Response.json({ jobs: [] }));
    await expect(readSmartRecruitersBoard('a', list.options)).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it('is left out, without a request, until it is switched on', async () => {
    const { asked, options } = board(many(1));
    const source = { provider: 'smartrecruiters', boardToken: 'a' } as const;
    await expect(new LiveJobFeed(options).listRoles(source)).rejects.toMatchObject({
      kind: 'rejected',
    });
    expect(asked).toEqual([]);
    const feed = new LiveJobFeed({ ...options, sources: ['smartrecruiters'] });
    expect((await feed.listRoles(source)).roles).toHaveLength(1);
  });
});
