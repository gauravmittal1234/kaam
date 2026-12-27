import { describe, expect, it } from 'vitest';
import { createLogger } from '@/lib/logger';
import type { CreditMeter } from '@/modules/finder-credits';
import type { FindPeopleQuery } from '@/ports/email-finder';
import { HunterEmailFinder } from './hunter';

/** Made-up people at a made-up company, in the shape Hunter documents. */
const PERSON = {
  value: 'Meera@Tidewater.example',
  type: 'personal',
  provenance: 'found',
  confidence: 94,
  sources: [
    { domain: 'old.example', uri: 'https://old.example/team', still_on_page: false },
    { domain: 'tidewater.example', uri: 'https://tidewater.example/team', still_on_page: true },
  ],
  first_name: 'Meera',
  last_name: 'Placeholder',
  position: 'Head of Product',
  seniority: 'executive',
  department: 'product',
  decision_maker: true,
  linkedin: 'https://linkedin.example/in/meera',
  twitter: 'meera',
  phone_number: '+91 00000 00000',
  verification: { date: '2026-12-01', status: 'valid' },
};
const people = (...emails: unknown[]) => ({
  data: { domain: 'tidewater.example', emails },
  meta: { results: emails.length },
});
const QUERY: FindPeopleQuery = {
  companyDomain: 'tidewater.example',
  departments: ['product'],
  seniorities: ['senior', 'executive'],
  limit: 10,
};
const KEY = 'hunter-key-123456';

interface Answer {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}

function setUp(answer: Answer | Error, room = 100) {
  const requests: { url: URL; headers: Headers; redirect: string | undefined }[] = [];
  const settled: number[] = [];
  const held: number[] = [];
  const lines: string[] = [];
  const credits: CreditMeter = {
    reserve: async (amount) => {
      if (amount > room) return null;
      held.push(amount);
      return { settle: async (used) => void settled.push(used) };
    },
  };
  const finder = new HunterEmailFinder({
    apiKey: KEY,
    credits,
    timeoutMs: 1000,
    logger: createLogger({ level: 'debug', write: (line) => lines.push(line) }),
    fetch: async (input, init) => {
      requests.push({
        url: new URL(String(input)),
        headers: new Headers(init?.headers),
        redirect: init?.redirect,
      });
      if (answer instanceof Error) throw answer;
      return new Response(
        typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body ?? {}),
        { status: answer.status ?? 200, headers: answer.headers },
      );
    },
  });
  return { finder, requests, settled, held, lines };
}

describe('finding people at a company', () => {
  it('asks for people of one department with a name and a title, with the key only in a header', async () => {
    const { finder, requests } = setUp({ body: people(PERSON) });
    await finder.findPeople(QUERY);
    const [request] = requests;
    expect(request!.url.origin + request!.url.pathname).toBe(
      'https://api.hunter.io/v2/domain-search',
    );
    expect(Object.fromEntries(request!.url.searchParams)).toEqual({
      domain: 'tidewater.example',
      type: 'personal',
      department: 'product',
      decision_maker: 'true',
      required_field: 'full_name,position',
      limit: '10',
    });
    expect(request!.headers.get('x-api-key')).toBe(KEY);
    expect(request!.url.href).not.toContain(KEY);
    expect(request!.redirect).toBe('error');
  });

  it('asks for everybody when juniors count too', async () => {
    const { finder, requests } = setUp({ body: people() });
    await finder.findPeople({ ...QUERY, seniorities: ['junior', 'senior', 'executive'] });
    expect(requests[0]!.url.searchParams.has('decision_maker')).toBe(false);
  });

  it('keeps the work details only: no phone number, no social links', async () => {
    const { finder } = setUp({ body: people(PERSON) });
    expect(await finder.findPeople(QUERY)).toEqual([
      {
        fullName: 'Meera Placeholder',
        position: 'Head of Product',
        department: 'product',
        seniority: 'executive',
        email: 'meera@tidewater.example',
        confidence: 'high',
        isVerified: true,
        provenance: 'web',
        // The page that still shows it, not the first one listed.
        sourceUrl: 'https://tidewater.example/team',
      },
    ]);
  });

  it('says when an address was worked out, and never calls it verified without a check', async () => {
    const inferred = {
      ...PERSON,
      provenance: 'inferred',
      confidence: 71,
      sources: [],
      verification: { date: null, status: 'accept_all' },
    };
    const { finder } = setUp({
      body: people(inferred, { ...inferred, provenance: 'something_new' }),
    });
    const found = await finder.findPeople(QUERY);
    expect(found).toHaveLength(2);
    for (const person of found) {
      expect(person).toMatchObject({
        provenance: 'worked_out',
        isVerified: false,
        confidence: 'medium',
        sourceUrl: null,
      });
    }
  });

  it('leaves out one it cannot use without losing the rest', async () => {
    const { finder } = setUp({
      body: people(
        { ...PERSON, last_name: null },
        { ...PERSON, position: null },
        { ...PERSON, type: 'generic' },
        { ...PERSON, value: 'not an address' },
        { ...PERSON, verification: { date: '2026-12-01', status: 'invalid' } },
        'nonsense',
        { ...PERSON, sources: [{ uri: 'javascript:alert(1)', still_on_page: true }] },
      ),
    });
    const found = await finder.findPeople(QUERY);
    expect(found).toHaveLength(1);
    expect(found[0]!.sourceUrl).toBeNull();
  });
});

describe('credits', () => {
  it('holds one credit for each ten people, and settles on what the service says it used', async () => {
    const { finder, held, settled } = setUp({
      body: people(PERSON),
      headers: { 'X-Credits-Used': '0.5' },
    });
    await finder.findPeople(QUERY);
    await finder.findPeople({ ...QUERY, limit: 25 });
    expect(held).toEqual([1, 3]);
    expect(settled).toEqual([0.5, 0.5]);
  });

  it('holds one credit for each address when it filters by job title, as is charged from January 2027', async () => {
    const { finder, held, requests } = setUp({ body: people() });
    await finder.findPeople({ ...QUERY, jobTitles: ['Head of Product', 'CPO, India'] });
    expect(held).toEqual([10]);
    // A comma separates titles there, so one inside a title cannot be sent.
    expect(requests[0]!.url.searchParams.get('job_titles')).toBe('Head of Product,CPO India');
  });

  it('keeps the whole hold when the service does not say what it used', async () => {
    const { finder, settled } = setUp({ body: people(PERSON) });
    await finder.findPeople(QUERY);
    expect(settled).toEqual([]);
  });

  it('asks nothing when the month’s credits are used up', async () => {
    const { finder, requests } = setUp({ body: people(PERSON) }, 0);
    await expect(finder.findPeople(QUERY)).rejects.toMatchObject({ kind: 'limit_reached' });
    expect(requests).toHaveLength(0);
  });

  it('gives the hold back after a refusal, and keeps it when nobody knows what happened', async () => {
    const refused = setUp({ status: 401, body: { errors: [{ id: 'x' }] } });
    await expect(refused.finder.findPeople(QUERY)).rejects.toThrow();
    expect(refused.settled).toEqual([0]);
    const lost = setUp(new TypeError('fetch failed'));
    await expect(lost.finder.findPeople(QUERY)).rejects.toMatchObject({ kind: 'unavailable' });
    expect(lost.settled).toEqual([]);
  });
});

describe('when it does not work', () => {
  it.each([
    [401, 'bad_key'],
    [403, 'rate_limited'],
    [429, 'limit_reached'],
    [400, 'refused'],
    [500, 'unavailable'],
  ])(
    'answers status %i with "%s", after one try, and logs no address and no key',
    async (status, kind) => {
      const { finder, requests, lines } = setUp({
        status,
        body: {
          errors: [{ id: 'some_id', code: status, details: `meera@tidewater.example ${KEY}` }],
        },
      });
      await expect(finder.findPeople(QUERY)).rejects.toMatchObject({
        name: 'EmailFinderError',
        kind,
      });
      expect(requests).toHaveLength(1);
      expect(lines.join('')).toContain('some_id');
      expect(lines.join('')).not.toMatch(/meera|hunter-key/);
    },
  );

  it('refuses an answer in another shape', async () => {
    for (const body of ['<html>', { data: { emails: 'none' } }]) {
      const { finder } = setUp({ body });
      await expect(finder.findPeople(QUERY)).rejects.toMatchObject({ kind: 'invalid_answer' });
    }
  });

  it('takes "asked not to be processed" and "no such domain" for nobody', async () => {
    for (const answer of [
      { status: 451, body: { errors: [{ id: 'claimed_email' }] } },
      { status: 400, body: { errors: [{ id: 'invalid_domain' }] } },
    ]) {
      const { finder } = setUp(answer);
      expect(await finder.findPeople(QUERY)).toEqual([]);
      expect(
        await finder.findWorkEmail({ fullName: 'A B', companyDomain: 'tidewater.example' }),
      ).toBeNull();
    }
  });

  it('gives up after its time limit', async () => {
    const finder = new HunterEmailFinder({
      apiKey: KEY,
      credits: { reserve: async () => ({ settle: async () => undefined }) },
      timeoutMs: 20,
      logger: createLogger({ level: 'error', write: () => undefined }),
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          const { signal } = init as { signal: AbortSignal };
          signal.addEventListener('abort', () => reject(signal.reason as Error));
        }),
    });
    await expect(finder.findPeople(QUERY)).rejects.toMatchObject({ kind: 'unavailable' });
  });
});

describe('finding the address of a named person', () => {
  const ANSWER = {
    data: {
      email: 'priya@tidewater.example',
      score: 97,
      position: 'Director',
      phone_number: '+91 1',
      provenance: 'found',
      verification: { date: '2026-12-01', status: 'valid' },
      sources: [{ uri: 'https://tidewater.example/about', still_on_page: true }],
    },
  };

  it('gives the address, how sure it is and where it was seen', async () => {
    const { finder, requests, held } = setUp({ body: ANSWER });
    expect(
      await finder.findWorkEmail({ fullName: 'Priya Example', companyDomain: 'tidewater.example' }),
    ).toEqual({
      email: 'priya@tidewater.example',
      confidence: 'high',
      isVerified: true,
      provenance: 'web',
      sourceUrl: 'https://tidewater.example/about',
    });
    expect(requests[0]!.url.pathname).toBe('/v2/email-finder');
    expect(Object.fromEntries(requests[0]!.url.searchParams)).toEqual({
      domain: 'tidewater.example',
      full_name: 'Priya Example',
    });
    expect(held).toEqual([1]);
  });

  it('gives null when there is no address, or one known not to work', async () => {
    for (const data of [
      { email: null, score: null, verification: { status: null } },
      { ...ANSWER.data, verification: { status: 'invalid' } },
    ]) {
      const { finder } = setUp({ body: { data } });
      expect(
        await finder.findWorkEmail({ fullName: 'P E', companyDomain: 'tidewater.example' }),
      ).toBeNull();
    }
  });
});
