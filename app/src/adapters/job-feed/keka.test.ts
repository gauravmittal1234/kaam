import { describe, expect, it } from 'vitest';
import { KEKA_PAUSE_MS, readKekaBoard } from './keka';
import { LiveJobFeed } from './live';

/** Made-up jobs in the shape of a Keka board. */
const NOW = new Date('2026-12-31T06:00:00Z');
const PORTAL = '00000000-1111-2222-3333-444444444444';
const place = (city: string, countryCode: string | null = 'IN') => ({
  id: 1,
  name: city,
  city,
  countryCode,
});
const job = (id: number, more: Record<string, unknown> = {}) => ({
  id,
  title: 'Field Sales Officer',
  description: '<div>Meet <b>shop owners</b> every day.</div><div>Freshers welcome.</div>',
  departmentName: 'Sales - West',
  jobLocations: [place('Surat')],
  jobType: 2,
  salaryRange: { currency: 'INR', salaryPeriod: 0 },
  publishedOn: '2026-12-20T05:22:38.233Z',
  ...more,
});
const read = (body: unknown, options: Parameters<typeof readKekaBoard>[1] = {}) =>
  readKekaBoard(`firm_${PORTAL}`, {
    fetch: async () => Response.json(body),
    sleep: async () => undefined,
    now: NOW,
    ...options,
  });

describe('the Keka reader', () => {
  it('takes being led to a page named 403 for a no, and not for a broken list', async () => {
    const led = (address: string) =>
      Object.defineProperties(new Response('<html>Not here</html>'), {
        redirected: { value: true },
        url: { value: address },
      });
    const asked = (address: string) =>
      read([], { isStrict: true, retries: 0, fetch: async () => led(address) });
    await expect(asked('https://firm.keka.com/careers/Content/403.html')).rejects.toMatchObject({
      kind: 'refused',
    });
    await expect(asked('https://firm.keka.com/careers/')).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it('reads a job with its words, its pay and its page, in one request and not in a hurry', async () => {
    const asked: string[] = [];
    const pauses: number[] = [];
    const board = [
      job(7, { title: 'Sales &amp; Service', salaryRange: { minimum: 240000, currency: 'INR' } }),
    ];
    const result = await read(board, {
      fetch: async (address) => {
        asked.push(String(address));
        return Response.json(board);
      },
      sleep: async (ms) => void pauses.push(ms),
    });
    expect(asked).toEqual([`https://firm.keka.com/careers/api/embedjobs/default/active/${PORTAL}`]);
    expect(pauses).toEqual([KEKA_PAUSE_MS]);
    expect(result).toMatchObject({
      onBoard: 1,
      roles: [
        {
          externalId: '7',
          title: 'Sales & Service',
          locations: ['Surat, India'],
          countryCode: 'IN',
          department: 'Sales - West',
          descriptionText: 'Meet shop owners every day.\n\nFreshers welcome.',
          applyUrl: 'https://firm.keka.com/careers/jobdetails/7',
          postedAt: new Date('2026-12-20T05:22:38.233Z'),
          pay: { min: 240000, max: null, currency: 'INR', interval: 'unstated' },
        },
      ],
    });
  });

  it('takes no figure that is too small to be pay in rupees', async () => {
    const range = (minimum: number, maximum: number) => ({
      salaryRange: { minimum, maximum, currency: 'INR' },
    });
    const { roles } = await read([
      job(1, { title: 'A', ...range(4, 6) }),
      job(2, { title: 'B', ...range(1, 1_000_001) }),
      job(3, { title: 'C', ...range(35_000, 45_000) }),
    ]);
    expect(roles.map(({ title, pay }) => [title, pay?.min, pay?.max])).toEqual([
      ['A', undefined, undefined],
      ['B', null, 1_000_001],
      ['C', 35_000, 45_000],
    ]);
  });

  it('makes one job of the same job in many towns', async () => {
    const { roles } = await read([
      job(1),
      job(2, { jobLocations: [place('RAJKOT'), place('Surat')] }),
    ]);
    expect(roles).toMatchObject([
      {
        externalId: '1',
        locations: ['Rajkot, India', 'Surat, India'],
        placeLinks: { 'Rajkot, India': 'https://firm.keka.com/careers/jobdetails/2' },
      },
    ]);
  });

  it('leaves out other countries and old postings, and claims no country that is not named', async () => {
    const { roles, onBoard } = await read([
      job(1, { title: 'A', jobLocations: [place('Austin', 'US')] }),
      job(2, { title: 'B', publishedOn: '2026-06-01T00:00:00Z' }),
      job(3, { title: 'C', jobLocations: [place('Pune', null)] }),
      job(4, { title: 'D', jobLocations: null }),
    ]);
    expect(onBoard).toBe(3);
    expect(roles.map((role) => [role.externalId, role.locations, role.countryCode])).toEqual([
      ['3', ['Pune'], null],
      ['4', [], null],
    ]);
  });

  it('gives only what is new or changed', async () => {
    const { roles } = await read([job(1), job(2, { title: 'Teller' })]);
    const known = new Map(roles.map((role) => [role.externalId, role.listHash!]));
    const paid = { minimum: 1, maximum: 300000, currency: 'INR' };
    const next = [job(1), job(2, { title: 'Teller', salaryRange: paid })];
    expect(await read(next, { known })).toMatchObject({
      roles: [{ externalId: '2' }],
      unchangedIds: ['1'],
    });
  });

  it('counts an odd posting, and takes an empty board as empty', async () => {
    const odd = [job(1), { id: 2, title: 'No words' }, 'x'];
    expect(await read(odd)).toMatchObject({ skipped: 2, skippedIds: ['2'] });
    expect(await read([])).toMatchObject({ roles: [], skipped: 0, onBoard: 0 });
    await expect(read({ jobs: [] })).rejects.toMatchObject({ kind: 'invalid_response' });
    await expect(readKekaBoard('firm.example/x')).rejects.toMatchObject({ kind: 'rejected' });
  });

  it('is asked nothing more, at any employer, after one "slow down"', async () => {
    const asked: string[] = [];
    const feed = new LiveJobFeed({
      sources: ['keka'],
      sleep: async () => undefined,
      fetch: async (address) => {
        asked.push(String(address));
        return String(address).endsWith('/robots.txt')
          ? new Response('User-agent: *\nDisallow: /\nAllow: /careers/')
          : new Response(null, { status: 429 });
      },
    });
    const from = (employer: string) =>
      feed.listRoles({ provider: 'keka', boardToken: `${employer}_${PORTAL}` });
    await expect(from('one')).rejects.toMatchObject({ kind: 'busy' });
    await expect(from('two')).rejects.toMatchObject({ kind: 'busy' });
    expect(asked).toHaveLength(2);
  });
});
