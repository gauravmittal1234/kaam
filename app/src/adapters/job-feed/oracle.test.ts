import { describe, expect, it } from 'vitest';
import { readOracleSite, splitTitle } from './oracle';

/** Made-up jobs in the shape of Oracle's candidate site. */
const NOW = new Date('2026-12-31T06:00:00Z');
const day = (ago: number) => new Date(NOW.getTime() - ago * 86_400_000).toISOString().slice(0, 10);
interface Job {
  Id: string;
  Title: string;
  PostedDate: string;
  PrimaryLocation: string;
  PrimaryLocationCountry: string;
  secondaryLocations: { Name: string; CountryCode: string }[];
}
const job = (id: number, title: string, place = 'Pune, Maharashtra, India', ago = 1): Job => ({
  Id: String(id),
  Title: title,
  PostedDate: day(ago),
  PrimaryLocation: place,
  PrimaryLocationCountry: place.endsWith('India') ? 'IN' : 'US',
  secondaryLocations: [],
});
interface Facet {
  Id: number;
  Name: string;
  TotalCount: number;
}

function site(jobs: Job[], { facets = [], total }: { facets?: Facet[]; total?: number } = {}) {
  const asked: string[] = [];
  const texts = new Map<string, Response>();
  const fetch = async (address: unknown) => {
    const url = decodeURIComponent(String(address));
    asked.push(url);
    const id = /ById;Id="([^"]+)"/.exec(url)?.[1];
    if (id) {
      return (
        texts.get(id)?.clone() ??
        Response.json({
          items: [
            {
              Id: id,
              Category: 'Consumer Bank',
              JobSchedule: 'Full time',
              WorkplaceTypeCode: 'ORA_ON_SITE',
              ExternalDescriptionStr: 'Meet people who want an account.',
              ExternalResponsibilitiesStr: 'Open accounts.\r\nKeep records.',
              ExternalQualificationsStr: null,
            },
          ],
        })
      );
    }
    const offset = Number(/offset=(\d+)/.exec(url)?.[1]);
    const placeId = Number(/selectedLocationsFacet=(\d+)/.exec(url)?.[1] ?? 0);
    const name = facets.find((facet) => facet.Id === placeId)?.Name ?? '';
    const inPlace = jobs.filter((each) => each.PrimaryLocation.endsWith(name));
    return Response.json({
      items: [
        {
          TotalJobsCount: placeId ? inPlace.length : (total ?? jobs.length),
          requisitionList: offset < 10_000 ? inPlace.slice(offset, offset + 200) : [],
          locationsFacet: facets,
        },
      ],
    });
  };
  const read = (options: Parameters<typeof readOracleSite>[1] = {}) =>
    readOracleSite('firm.fa.em2.oraclecloud.com_CX_1', {
      fetch,
      sleep: async () => undefined,
      now: NOW,
      ...options,
    });
  const lists = () => asked.filter((url) => url.includes('findReqs'));
  return { asked, lists, texts, read };
}

describe('the Oracle reader', () => {
  it('reads a job with its words, and its page', async () => {
    const { read } = site([job(7, 'Teller')]);
    expect((await read()).roles).toMatchObject([
      {
        externalId: '7',
        title: 'Teller',
        locations: ['Pune, India'],
        department: 'Consumer Bank',
        employmentType: 'Full-time',
        descriptionText:
          'Meet people who want an account.\n\nResponsibilities\nOpen accounts.\nKeep records.',
        applyUrl:
          'https://firm.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/7',
        postedAt: new Date(`${day(1)}T00:00:00Z`),
      },
    ]);
  });

  it('takes a bank’s own numbers out of the title', () => {
    expect(splitTitle('Branch Manager_BRANCH BANKING_0125__1009764')).toEqual({
      title: 'Branch Manager',
      team: 'branch banking',
    });
    expect(splitTitle('Relationship Manager_0412__100')).toEqual({
      title: 'Relationship Manager',
      team: null,
    });
    expect(splitTitle('Engineer, C++')).toEqual({ title: 'Engineer, C++', team: null });
  });

  it('asks for the words of one job, however many places it is in', async () => {
    const { asked, read } = site([
      job(3, 'Teller_BRANCH_01', 'JAIPUR, RAJASTHAN, India'),
      job(2, 'Teller_BRANCH_02'),
      job(1, 'Teller_BRANCH_03', 'Maharashtra, India'),
      job(4, 'Teller_LOANS_03'),
    ]);
    const { roles } = await read();
    expect(roles.map((role) => [role.externalId, role.locations])).toEqual([
      ['1', ['Jaipur, India', 'Pune, India']],
      ['4', ['Pune, India']],
    ]);
    expect(asked).toHaveLength(3);
  });

  it('does not ask for the words of a job it has', async () => {
    const jobs = [job(1, 'Teller'), job(2, 'Clerk')];
    const { roles } = await site(jobs).read();
    const known = new Map(roles.map((role) => [role.externalId, role.listHash!]));
    const again = site([...jobs, job(3, 'Guard')]);
    expect(await again.read({ known })).toMatchObject({
      roles: [{ externalId: '3' }],
      unchangedIds: ['1', '2'],
    });
    expect(again.asked).toHaveLength(2);
  });

  it('stops at the first page of old jobs', async () => {
    const jobs = Array.from({ length: 1000 }, (_, n) =>
      job(n + 1, `Teller ${n}`, undefined, n < 250 ? 1 : 90),
    );
    const { lists, read } = site(jobs);
    const result = await read({ maxDetails: 1 });
    expect(lists()).toHaveLength(3);
    expect(result).toMatchObject({ onBoard: 1000, isIncomplete: false });
    expect(result.roles.length + result.pendingIds!.length).toBe(250);
  });

  it('asks a worldwide employer for India alone', async () => {
    const jobs = [job(1, 'Clerk', 'Austin, TX, United States'), job(2, 'Teller')];
    const facets = [
      { Id: 1, Name: 'United States', TotalCount: 1 },
      { Id: 2, Name: 'India', TotalCount: 1 },
    ];
    const { lists, read } = site(jobs, { facets });
    expect((await read()).roles.map((role) => role.externalId)).toEqual(['2']);
    expect(lists()[1]).toContain('selectedLocationsFacet=2');
  });

  it('goes on place by place past the most that one list gives', async () => {
    const places = ['Pune, Maharashtra, India', 'Surat, Gujarat, India'];
    const jobs = Array.from({ length: 10_400 }, (_, n) =>
      job(n + 1, `Teller ${n % 50}`, places[n < 10_200 ? 0 : 1]),
    );
    const facets = [
      { Id: 9, Name: 'India', TotalCount: 10_400 },
      { Id: 5, Name: 'Maharashtra, India', TotalCount: 10_200 },
      { Id: 6, Name: 'Gujarat, India', TotalCount: 200 },
    ];
    const { lists, read } = site(jobs, { facets });
    const result = await read({ maxDetails: 0 });
    expect(result.isIncomplete).toBe(true);
    // Never past the end, and Surat is reached.
    expect(lists().some((url) => /offset=(10000|1[1-9]\d{3})/.test(url))).toBe(false);
    expect(lists().at(-1)).toContain('selectedLocationsFacet=6');
  });

  it('never takes half a list for the whole', async () => {
    const { read } = site([job(1, 'Teller')], { total: 900 });
    expect(await read()).toMatchObject({ isIncomplete: true, roles: [{ externalId: '1' }] });
    const broken = readOracleSite('firm.fa.em2.oraclecloud.com_CX_1', {
      fetch: async () => Response.json({ items: [{ jobs: [] }] }),
    });
    await expect(broken).rejects.toMatchObject({ kind: 'invalid_response' });
  });

  it('keeps what it has when the site stops answering, and tells of a refusal', async () => {
    const jobs = [job(1, 'Teller'), job(2, 'Clerk'), job(3, 'Guard')];
    const down = site(jobs);
    down.texts.set('2', new Response(null, { status: 500 }));
    const result = await down.read({ known: new Map([['1', 'old']]) });
    expect(result).toMatchObject({ isCutShort: true, roles: [{ externalId: '1' }] });
    expect(result.pendingIds).toHaveLength(2);
    const shut = site(jobs);
    for (const id of ['1', '2', '3']) shut.texts.set(id, new Response(null, { status: 403 }));
    await expect(shut.read({ isStrict: true })).rejects.toMatchObject({ kind: 'refused' });
  });

  it('asks no other host', async () => {
    await expect(readOracleSite('firm.example_CX_1')).rejects.toMatchObject({ kind: 'rejected' });
  });
});
