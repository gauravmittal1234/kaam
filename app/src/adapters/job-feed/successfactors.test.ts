import { describe, expect, it } from 'vitest';
import { ItemReader, readPlace, readSuccessFactorsSite } from './successfactors';

/** Made-up jobs in the shape of a SuccessFactors feed. */
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
interface Made {
  id: number;
  title: string;
  place: string;
  text?: string;
}
const TEXT =
  'You sell home loans to families, visit builders every week, keep the papers in order and answer to the branch head. A degree helps, and so does a two wheeler.';
const item = ({ id, title, place, text = TEXT }: Made) =>
  `<item><title>${escape(`${title} (${place})`)}</title><description><![CDATA[${escape(
    `<div><p>${text}</p><h2>Other</h2><div> null </div></div>`,
  )}]]></description><link>https://careers.firm.example/job/${id}/</link><guid isPermaLink="false">${id}</guid><g:id>${id}</g:id><g:expiration_date>2027-01-29</g:expiration_date><g:employer>Firm</g:employer><g:location>${escape(place)}</g:location></item>`;
const feed = (items: string[], end = '</channel></rss>') =>
  `<?xml version="1.0"?><rss xmlns:g="x"><channel><title>Firm</title>${items.join('')}${end}`;

const PUNE = 'Pune, IND-27, IN, 411005';
function read(body: string, options: Parameters<typeof readSuccessFactorsSite>[1] = {}) {
  // In small pieces, cut anywhere, as it comes over the wire.
  const bytes = new TextEncoder().encode(body);
  const pieces: Uint8Array[] = [];
  for (let at = 0; at < bytes.length; at += 97) pieces.push(bytes.slice(at, at + 97));
  return readSuccessFactorsSite('careers.firm.example', {
    fetch: async () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            const piece = pieces.shift();
            if (piece) controller.enqueue(piece);
            else controller.close();
          },
        }),
      ),
    sleep: async () => undefined,
    ...options,
  });
}

describe('the SuccessFactors reader', () => {
  it('reads a job in India: its name, place, words and page', async () => {
    const { roles } = await read(
      feed([
        item({ id: 1, title: 'Sales Officer – Home & Loans', place: PUNE }),
        item({ id: 2, title: 'Developer', place: 'Taipei, TWN-TWN, TW' }),
      ]),
    );
    expect(roles).toMatchObject([
      {
        externalId: '1',
        title: 'Sales Officer – Home & Loans',
        locations: ['Pune, India'],
        countryCode: 'IN',
        applyUrl: 'https://careers.firm.example/job/1/',
        postedAt: null,
      },
    ]);
    expect(roles[0]!.descriptionText).toBe(`${TEXT}\n\nOther`);
  });

  it('finds the country wherever it stands', () => {
    expect(readPlace('IN')).toEqual({ country: 'IN', city: null });
    expect(readPlace('Kochi, IND-32, IN')).toEqual({ country: 'IN', city: 'Kochi' });
    expect(readPlace('Bengaluru, IN')).toEqual({ country: 'IN', city: 'Bengaluru' });
    expect(readPlace('Rangpo, Sikkim, India')).toEqual({ country: 'IN', city: 'Rangpo' });
    expect(readPlace('Colombo')).toEqual({ country: null, city: null });
    // Indiana.
    expect(readPlace('Carmel, IN, US, 46032')).toEqual({ country: 'US', city: 'Carmel' });
  });

  it('makes one job of the same job in several places, with a page for each', async () => {
    const jobs = [
      item({ id: 11, title: 'Teller', place: PUNE }),
      item({ id: 10, title: 'Teller', place: 'Kochi, IND-32, IN' }),
      item({ id: 12, title: 'Teller', place: PUNE, text: `${TEXT} Now.` }),
      item({ id: 13, title: 'Teller', place: PUNE, text: 'Count cash all day in a quiet town.' }),
    ];
    const { roles } = await read(feed(jobs));
    expect(roles.map((role) => [role.externalId, role.locations])).toEqual([
      ['10', ['Kochi, India', 'Pune, India']],
      ['13', ['Pune, India']],
    ]);
    expect(roles[0]!.placeLinks).toEqual({
      'Pune, India': 'https://careers.firm.example/job/11/',
    });
    // The posting Rolish has already stays the one that stands for them.
    const known = new Map([['12', 'old']]);
    expect((await read(feed(jobs), { known })).roles[0]).toMatchObject({ externalId: '12' });
  });

  it('says so when nothing changed, and only then', async () => {
    const jobs = [item({ id: 1, title: 'Teller', place: PUNE })];
    const [role] = (await read(feed(jobs))).roles;
    const known = new Map([['1', role!.listHash!]]);
    expect(await read(feed(jobs), { known })).toMatchObject({ roles: [], unchangedIds: ['1'] });
    const more = [...jobs, item({ id: 2, title: 'Teller', place: 'Surat, IND-24, IN' })];
    expect((await read(feed(more), { known })).roles).toHaveLength(1);
  });

  it('takes no more than its share, spread over kinds of work and places', async () => {
    const jobs = Array.from({ length: 300 }, (_, n) =>
      item({ id: 1000 + n, title: `Software Engineer ${n}x`, place: PUNE }),
    );
    jobs.push(item({ id: 1, title: 'Relationship Manager', place: 'Surat, IND-24, IN' }));
    jobs.push(item({ id: 2, title: 'HR Executive', place: 'Kochi, IND-32, IN' }));
    const result = await read(feed(jobs), { most: 10 });
    expect(result).toMatchObject({ onBoard: 302 });
    expect(result.roles).toHaveLength(10);
    expect(result.roles.map((role) => role.externalId)).toEqual(expect.arrayContaining(['1', '2']));
  });

  it('refuses half a feed, something else, and one job without an end', async () => {
    const jobs = [item({ id: 1, title: 'Teller', place: PUNE })];
    for (const body of [feed(jobs, ''), '<html>Not found</html>', '']) {
      await expect(read(body)).rejects.toMatchObject({ kind: 'invalid_response' });
    }
    const reader = new ItemReader(() => undefined);
    expect(() => reader.take(`<item>${'x'.repeat(2_000_001)}`)).toThrow();
    await expect(read(feed(jobs), { maxBytes: 100 })).rejects.toMatchObject({
      kind: 'invalid_response',
    });
    await expect(readSuccessFactorsSite('localhost', {})).rejects.toMatchObject({
      kind: 'rejected',
    });
  });

  it('leaves out one odd job and says which', async () => {
    const odd = item({ id: 5, title: 'Teller', place: PUNE }).replace('https://', 'ftp://');
    expect(await read(feed([odd, item({ id: 6, title: 'Clerk', place: PUNE })]))).toMatchObject({
      skipped: 1,
      skippedIds: ['5'],
      roles: [{ externalId: '6' }],
    });
  });
});
