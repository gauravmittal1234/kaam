import { z } from 'zod';
import type { Logger } from '@/lib/logger';
import type { CreditMeter } from '@/modules/finder-credits';
import {
  EmailFinderError,
  type EmailFinderErrorKind,
  type EmailFinderPort,
  type EmailFinderQuery,
  type FindPeopleQuery,
  type FoundEmail,
  type FoundPerson,
} from '@/ports/email-finder';

const BASE = 'https://api.hunter.io/v2/';
/** One credit covers up to this many addresses, unless a dearer filter is used. */
const ADDRESSES_PER_CREDIT = 10;

export interface HunterOptions {
  apiKey: string;
  credits: CreditMeter;
  logger: Logger;
  /** For the one try. Default 15 s. */
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const sources = z
  .array(z.object({ uri: z.string(), still_on_page: z.boolean().nullish() }))
  .catch([]);
const verification = z.object({ status: z.string().nullish() }).nullish();
const address = z.string().trim().toLowerCase().max(255).pipe(z.email());

/**
 * Only the fields named here leave the adapter. Hunter also sends phone numbers and links to
 * social profiles: they are dropped at this point and never stored or logged.
 */
const personSchema = z.object({
  value: address,
  type: z.literal('personal'),
  provenance: z.string().nullish(),
  confidence: z.number().nullish(),
  sources,
  first_name: z.string().trim().min(1),
  last_name: z.string().trim().min(1),
  position: z.string().trim().min(1),
  seniority: z.enum(['junior', 'senior', 'executive']).nullish().catch(null),
  department: z.string().nullish(),
  verification,
});
const searchSchema = z.object({ data: z.object({ emails: z.array(z.unknown()) }) });

const finderSchema = z.object({
  data: z.object({
    email: address.nullish(),
    score: z.number().nullish(),
    provenance: z.string().nullish(),
    sources,
    verification,
  }),
});

const confidenceOf = (score: number | null | undefined): FoundEmail['confidence'] =>
  (score ?? 0) >= 90 ? 'high' : (score ?? 0) >= 70 ? 'medium' : 'low';

/** An address Hunter checked and found not to work is no address. */
const isUsable = (status: string | null | undefined) =>
  !status || ['valid', 'accept_all', 'unknown'].includes(status);

/** A page that still shows the address, or else one that did. */
function sourceOf(list: z.output<typeof sources>): string | null {
  const pages = list.filter(({ uri }) => /^https?:\/\/\S+$/.test(uri) && uri.length <= 500);
  return (pages.find((page) => page.still_on_page) ?? pages[0])?.uri ?? null;
}

const describe = (item: {
  provenance?: string | null | undefined;
  sources: z.output<typeof sources>;
  verification?: { status?: string | null | undefined } | null | undefined;
}) => ({
  isVerified: item.verification?.status === 'valid',
  // Anything but a plain "found" is the weaker claim.
  provenance: item.provenance === 'found' ? ('web' as const) : ('worked_out' as const),
  sourceUrl: sourceOf(item.sources),
});

/**
 * Finds people and their work addresses through Hunter (https://hunter.io/api-documentation/v2).
 *
 * One try for each request: a second could cost a second credit. The key travels in a header,
 * never in the address. Logs hold the status, Hunter's name for a problem, and counts.
 *
 * From 12 January 2027 a search filtered by seniority or job title costs a credit for each
 * address, ten times as much. So seniority goes as `decision_maker`, which is not on that list.
 */
export class HunterEmailFinder implements EmailFinderPort {
  private readonly options: Required<HunterOptions>;

  constructor(options: HunterOptions) {
    if (!options.apiKey) throw new Error('HunterEmailFinder needs a key.');
    this.options = { timeoutMs: 15_000, fetch: globalThis.fetch, ...options };
  }

  async findPeople(query: FindPeopleQuery): Promise<FoundPerson[]> {
    const params = new URLSearchParams({
      domain: query.companyDomain,
      type: 'personal',
      required_field: 'full_name,position',
      limit: String(query.limit),
    });
    if (query.departments.length > 0) params.set('department', query.departments.join(','));
    if (query.seniorities.length > 0 && !query.seniorities.includes('junior')) {
      params.set('decision_maker', 'true');
    }
    const titles = (query.jobTitles ?? []).map((title) => title.replace(/\s*,\s*/g, ' ').trim());
    if (titles.length > 0) params.set('job_titles', titles.join(','));

    const cost = titles.length > 0 ? query.limit : Math.ceil(query.limit / ADDRESSES_PER_CREDIT);
    const answer = await this.get('domain-search', params, cost, searchSchema, query.signal);
    const people: FoundPerson[] = [];
    for (const item of answer?.data.emails ?? []) {
      const parsed = personSchema.safeParse(item);
      if (!parsed.success || !isUsable(parsed.data.verification?.status)) continue;
      const person = parsed.data;
      people.push({
        fullName: `${person.first_name} ${person.last_name}`,
        position: person.position,
        department: person.department ?? null,
        seniority: person.seniority ?? null,
        email: person.value,
        confidence: confidenceOf(person.confidence),
        ...describe(person),
      });
    }
    return people;
  }

  async findWorkEmail(query: EmailFinderQuery): Promise<FoundEmail | null> {
    const params = new URLSearchParams({
      domain: query.companyDomain,
      full_name: query.fullName,
    });
    const answer = await this.get('email-finder', params, 1, finderSchema);
    const found = answer?.data;
    if (!found?.email || !isUsable(found.verification?.status)) return null;
    return { email: found.email, confidence: confidenceOf(found.score), ...describe(found) };
  }

  /** Null: there is nobody, or they asked Hunter not to pass their details on. */
  private async get<T>(
    path: string,
    params: URLSearchParams,
    cost: number,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T | null> {
    const hold = await this.options.credits.reserve(cost);
    if (!hold) throw new EmailFinderError('limit_reached', 'This month’s credits are used up.');
    const limit = AbortSignal.timeout(this.options.timeoutMs);
    let response: Response;
    let body: unknown;
    try {
      response = await this.options.fetch(`${BASE}${path}?${params.toString()}`, {
        headers: { 'X-API-KEY': this.options.apiKey, Accept: 'application/json' },
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, limit]) : limit,
      });
      const text = await response.text();
      body = parseJson(text);
    } catch {
      // It may have been counted there, so the hold stays. The cause can hold the address asked for.
      this.options.logger.warn('hunter.no_answer', { path });
      throw new EmailFinderError('unavailable', 'Hunter did not answer.');
    }

    if (!response.ok) {
      const id = problemId(body);
      if (response.status < 500) await hold.settle(0);
      this.options.logger.warn('hunter.refused', { path, status: response.status, problem: id });
      if (response.status === 451 || id === 'invalid_domain') return null;
      throw new EmailFinderError(
        kindOf(response.status),
        `Hunter answered with status ${response.status}.`,
      );
    }
    const used = Number(response.headers.get('x-credits-used') ?? Number.NaN);
    if (Number.isFinite(used) && used >= 0) await hold.settle(used);
    const parsed = schema.safeParse(body);
    this.options.logger.info('hunter.answered', {
      path,
      creditsUsed: Number.isFinite(used) ? used : null,
      isReadable: parsed.success,
    });
    if (!parsed.success) {
      throw new EmailFinderError('invalid_answer', 'Hunter’s answer was not in the known shape.');
    }
    return parsed.data;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function kindOf(status: number): EmailFinderErrorKind {
  if (status === 401) return 'bad_key';
  if (status === 403) return 'rate_limited';
  if (status === 429) return 'limit_reached';
  return status >= 500 ? 'unavailable' : 'refused';
}

const problemSchema = z.object({
  errors: z.array(z.object({ id: z.string().regex(/^[a-z_]{1,60}$/) })).min(1),
});

/** Hunter's name for the problem. Its explanation can repeat what was asked, so it is not read. */
function problemId(body: unknown): string | null {
  return problemSchema.safeParse(body).data?.errors[0]?.id ?? null;
}
