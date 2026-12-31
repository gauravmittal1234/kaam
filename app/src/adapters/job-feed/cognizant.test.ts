import { describe, expect, it } from 'vitest';
import { COGNIZANT_BOARD, readCognizant } from './cognizant';

/** Made-up jobs in the shape of Cognizant's feed. */
const NOW = new Date('2026-12-31T06:00:00Z');
const job = (id: string, more: Record<string, string> = {}) =>
  `<job>${Object.entries({
    title: 'Claims Associate',
    date: 'Mon, 21 Dec 2026 10:00:00 GMT',
    requisitionid: id,
    url: `https://careers.cognizant.com/india-en/jobs/${id}/claims-associate/`,
    city: 'CHENNAI',
    state: 'Tamil Nadu',
    country: 'India',
    description: '<style> a { color: red; } </style><p>Check claims &amp; call clinics.</p>',
    jobtype: 'Full-time',
    category: 'Business Processes',
    remotetype: 'Hybrid remote',
    lastactivitydate: 'Wed, 30 Dec 2026 16:50:10 GMT',
    ...more,
  })
    .map(([tag, value]) => `<${tag}><![CDATA[${value}]]></${tag}>`)
    .join('')}</job>`;
const feed = (...jobs: string[]) =>
  `<?xml version="1.0"?><source><publisher>Cognizant</publisher>${jobs.join('')}</source>`;
const read = (body: string, options: Parameters<typeof readCognizant>[1] = {}) =>
  readCognizant(COGNIZANT_BOARD, { fetch: async () => new Response(body), now: NOW, ...options });

describe('the Cognizant reader', () => {
  it('reads a job in India with its words, and its page', async () => {
    expect(await read(feed(job('0001'), job('0002', { country: 'Colombia' })))).toMatchObject({
      onBoard: 1,
      roles: [
        {
          externalId: '0001',
          title: 'Claims Associate',
          locations: ['Chennai, India'],
          countryCode: 'IN',
          isRemote: null,
          department: 'Business Processes',
          employmentType: 'Full-time',
          descriptionText: 'Check claims & call clinics.',
          applyUrl: 'https://careers.cognizant.com/india-en/jobs/0001/claims-associate/',
          postedAt: new Date('2026-12-21T10:00:00Z'),
        },
      ],
    });
  });

  it('makes one job of the same job in two cities', async () => {
    const { roles } = await read(feed(job('1'), job('2', { city: 'Kochi' })));
    expect(roles).toMatchObject([
      {
        locations: ['Chennai, India', 'Kochi, India'],
        placeLinks: {
          'Kochi, India': 'https://careers.cognizant.com/india-en/jobs/2/claims-associate/',
        },
      },
    ]);
  });

  it('goes by the day of posting: the last activity is recent for every job', async () => {
    const { roles } = await read(feed(job('1', { date: 'Mon, 05 Oct 2026 10:00:00 GMT' })));
    expect(roles).toEqual([]);
  });

  it('gives only what is new or changed', async () => {
    const { roles } = await read(feed(job('1')));
    const known = new Map(roles.map((role) => [role.externalId, role.listHash!]));
    const next = feed(job('1'), job('2', { title: 'Nurse Reviewer', remotetype: 'Fully remote' }));
    expect(await read(next, { known })).toMatchObject({
      roles: [{ externalId: '2', isRemote: true }],
      unchangedIds: ['1'],
    });
  });

  it('counts an odd posting, and never sends anybody to another site', async () => {
    const odd = feed(job('1', { url: 'https://other.example/1' }), job('2', { title: '' }));
    expect(await read(odd)).toMatchObject({ roles: [], skipped: 2, skippedIds: ['1', '2'] });
  });

  it('refuses half a feed, another page and another site', async () => {
    const half = feed(job('1')).slice(0, -20);
    await expect(read(half)).rejects.toMatchObject({ kind: 'invalid_response' });
    await expect(read('<html>Hello</html>')).rejects.toMatchObject({ kind: 'invalid_response' });
    await expect(readCognizant('www.example.com')).rejects.toMatchObject({ kind: 'rejected' });
    const wall = read('<!doctype html><title>Access Denied</title>', { isStrict: true });
    await expect(wall).rejects.toMatchObject({ kind: 'refused' });
  });
});
