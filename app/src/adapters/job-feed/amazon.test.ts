import { describe, expect, it } from 'vitest';
import { AMAZON_BOARD, daysSince, readAmazon } from './amazon';

/** Made-up jobs in the shape of Amazon's search. */
const NOW = new Date('2026-12-31T06:00:00Z');
const at = (city: string, type = 'ONSITE', country = 'IN') =>
  JSON.stringify({ normalizedCityName: city, countryIso2a: country, type });
const job = (id: number, title: string, more: Record<string, unknown> = {}) => ({
  id_icims: String(id),
  title,
  job_path: `/en/jobs/${id}/a-job`,
  description: `Pack parcels for shelf ${id}.<br/>Keep the aisle clear.`,
  basic_qualifications: 'A school leaving certificate',
  preferred_qualifications: null,
  job_category: 'Fulfillment',
  job_schedule_type: 'full-time',
  posted_date: 'December 20, 2026',
  updated_time: '3 days',
  locations: [at('Pune')],
  ...more,
});

function site(jobs: unknown[], hits = jobs.length) {
  const asked: string[] = [];
  const read = (options: Parameters<typeof readAmazon>[1] = {}) =>
    readAmazon(AMAZON_BOARD, {
      fetch: async (address) => {
        asked.push(String(address));
        const offset = Number(/offset=(\d+)/.exec(String(address))?.[1]);
        return Response.json({ hits, jobs: jobs.slice(offset, offset + 100) });
      },
      sleep: async () => undefined,
      now: NOW,
      ...options,
    });
  return { asked, read };
}

describe('the Amazon reader', () => {
  it('reads a job with its words, and its page', async () => {
    const { asked, read } = site([job(7, 'Warehouse Associate')]);
    expect(await read()).toMatchObject({
      onBoard: 1,
      isIncomplete: false,
      roles: [
        {
          externalId: '7',
          title: 'Warehouse Associate',
          locations: ['Pune, India'],
          countryCode: 'IN',
          isRemote: null,
          department: 'Fulfillment',
          employmentType: 'Full-time',
          descriptionText:
            'Pack parcels for shelf 7.\nKeep the aisle clear.\n\nBasic qualifications\nA school leaving certificate',
          applyUrl: 'https://www.amazon.jobs/en/jobs/7/a-job',
          postedAt: new Date('2026-12-20T00:00:00Z'),
        },
      ],
    });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('normalized_country_code%5B%5D=IND');
  });

  it('keeps the places in India, and knows work from home', async () => {
    const { roles } = await site([
      job(1, 'Clerk', { locations: [at('CHENNAI'), at('Austin', 'ONSITE', 'US'), 'not json'] }),
      job(2, 'Support Agent', { locations: [at('Kolkata - Virtual', 'VIRTUAL')] }),
      job(3, 'Night Agent', { locations: [at('Virtual', 'VIRTUAL')] }),
      job(4, 'Driver', { locations: [at('Austin', 'ONSITE', 'US')] }),
    ]).read();
    expect(roles.map((role) => [role.externalId, role.locations, role.isRemote])).toEqual([
      ['1', ['Chennai, India'], null],
      ['2', ['Kolkata, India'], true],
      ['3', ['India'], true],
    ]);
  });

  it('leaves out an old posting, unless it was changed since', async () => {
    const old = { posted_date: 'August 12, 2026' };
    const { roles } = await site([
      job(1, 'Clerk', { ...old, updated_time: '4 months' }),
      job(2, 'Teller', { ...old, updated_time: '9 days' }),
      job(3, 'Guard', { ...old, updated_time: null }),
    ]).read();
    expect(roles.map((role) => role.externalId)).toEqual(['2']);
    expect(['about 14 hours', '1 day', 'about 1 month', 'soon'].map(daysSince)).toEqual([
      0,
      1,
      30,
      null,
    ]);
  });

  it('reads every page once, and says when the list came up short', async () => {
    const jobs = Array.from({ length: 250 }, (_, n) => job(n + 1, `Clerk ${n}`));
    const whole = site(jobs);
    expect(await whole.read()).toMatchObject({ isIncomplete: false, onBoard: 250 });
    expect(whole.asked).toHaveLength(3);
    expect(await site(jobs, 400).read()).toMatchObject({ isIncomplete: true });
    // A posting that came twice hides one that was not shown.
    expect(await site([...jobs.slice(0, 249), jobs[0]]).read()).toMatchObject({
      isIncomplete: true,
    });
  });

  it('gives only what is new or changed', async () => {
    const jobs = [job(1, 'Clerk'), job(2, 'Teller')];
    const { roles } = await site(jobs).read();
    const known = new Map(roles.map((role) => [role.externalId, role.listHash!]));
    const next = [job(1, 'Clerk', { updated_time: '4 days' }), job(2, 'Teller II')];
    expect(await site(next).read({ known })).toMatchObject({
      roles: [{ externalId: '2', title: 'Teller II' }],
      unchangedIds: ['1'],
    });
  });

  it('counts an odd posting, and refuses another shape or another site', async () => {
    const odd = await site([
      job(1, 'Clerk'),
      { id_icims: '9' },
      null,
      job(8, 'Cook', { job_path: '//other.example/x' }),
    ]).read();
    expect(odd).toMatchObject({ skipped: 3, skippedIds: ['9', '8'], isIncomplete: false });
    const other = readAmazon(AMAZON_BOARD, { fetch: async () => Response.json({ jobs: [] }) });
    await expect(other).rejects.toMatchObject({ kind: 'invalid_response' });
    await expect(readAmazon('www.example.com')).rejects.toMatchObject({ kind: 'rejected' });
  });

  it('stops at once when it is refused', async () => {
    let asked = 0;
    const read = readAmazon(AMAZON_BOARD, {
      isStrict: true,
      fetch: async () => {
        asked += 1;
        return new Response(null, { status: 403 });
      },
    });
    await expect(read).rejects.toMatchObject({ kind: 'refused' });
    expect(asked).toBe(1);
  });
});
