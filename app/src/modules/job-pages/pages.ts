import { INDIA_CITIES } from '@/modules/roles';
import { countBy } from './facts';
import { ALL_KINDS, kindOfSlug, type Kind } from './kinds';
import { slugOf, type PageCompany, type PageJob, type Snapshot } from './snapshot';

/**
 * Which pages exist today. A page needs enough jobs to be worth more than the search, enough
 * companies not to be one company's page under another name, and must not hold the same jobs as
 * the page above it. Everything else has no page, no link and no line in the sitemap.
 */
export const LEAST_JOBS = 10;
export const LEAST_COMPANIES = 3;
export const LEAST_COMPANY_JOBS = 5;
/** A city with this share of all jobs of a kind would be the same page again. */
const SAME_PAGE = 0.85;

export interface City {
  slug: string;
  name: string;
  /** The name many people still type. */
  alsoKnownAs: string | null;
}

const ALSO: Record<string, string> = { Bengaluru: 'Bangalore', Gurugram: 'Gurgaon' };
export const CITIES: readonly City[] = INDIA_CITIES.map((name) => ({
  slug: slugOf(name),
  name,
  alsoKnownAs: ALSO[name] ?? null,
}));
const cityBySlug = new Map(CITIES.map((city) => [city.slug, city]));
const cityByName = new Map(CITIES.map((city) => [city.name, city]));
export const cityNamed = (name: string): City | null => cityByName.get(name) ?? null;

export type ListPage =
  | { type: 'kind'; kind: Kind; city: null; jobs: PageJob[] }
  | { type: 'city'; kind: null; city: City; jobs: PageJob[] }
  | { type: 'pair'; kind: Kind; city: City; jobs: PageJob[] }
  | { type: 'company'; company: PageCompany; jobs: PageJob[] };

export const ROOT = '/open-jobs';
export const pathOf = {
  kind: (kind: Kind) => `${ROOT}/${kind.slug}`,
  city: (city: City) => `${ROOT}/in/${city.slug}`,
  pair: (kind: Kind, city: City) => `${ROOT}/${kind.slug}/${city.slug}`,
  company: (company: PageCompany) => `${ROOT}/companies/${company.slug}`,
  job: (id: number, title: string) => `${ROOT}/job/${id}-${slugOf(title).slice(0, 80)}`,
  report: (month?: string) => `${ROOT}/report${month ? `/${month}` : ''}`,
};
export function pagePath(page: ListPage): string {
  if (page.type === 'company') return pathOf.company(page.company);
  if (page.type === 'pair') return pathOf.pair(page.kind, page.city);
  return page.type === 'kind' ? pathOf.kind(page.kind) : pathOf.city(page.city);
}

/** With more than this share of the jobs, one company makes the page its own. */
const ONE_COMPANY = 0.75;

function isEnough(jobs: PageJob[]): boolean {
  const companies = countBy(jobs.map((job) => String(job.companyId)));
  return (
    jobs.length >= LEAST_JOBS &&
    companies.length >= LEAST_COMPANIES &&
    companies[0]!.count <= jobs.length * ONE_COMPANY
  );
}

export interface Pages {
  /** By address. */
  all: Map<string, ListPage>;
  kinds: Extract<ListPage, { type: 'kind' }>[];
  cities: Extract<ListPage, { type: 'city' }>[];
  pairs: Extract<ListPage, { type: 'pair' }>[];
  companies: Extract<ListPage, { type: 'company' }>[];
}

const mostJobs = (a: ListPage, b: ListPage) =>
  b.jobs.length - a.jobs.length || pagePath(a).localeCompare(pagePath(b));

export function pagesOf(snapshot: Snapshot): Pages {
  const kinds = ALL_KINDS.map((kind) => ({
    type: 'kind' as const,
    kind,
    city: null,
    jobs: snapshot.open.filter((job) => job.kind === kind.slug),
  }))
    .filter((page) => isEnough(page.jobs))
    .sort(mostJobs);
  const cities = CITIES.map((city) => ({
    type: 'city' as const,
    kind: null,
    city,
    jobs: snapshot.open.filter((job) => job.cities.includes(city.name)),
  }))
    .filter((page) => isEnough(page.jobs))
    .sort(mostJobs);
  const pairs = kinds
    .flatMap(({ kind, jobs }) =>
      cities.map(({ city }) => ({
        type: 'pair' as const,
        kind,
        city,
        whole: jobs.length,
        jobs: jobs.filter((job) => job.cities.includes(city.name)),
      })),
    )
    .filter((page) => isEnough(page.jobs) && page.jobs.length < page.whole * SAME_PAGE)
    .sort(mostJobs);
  const companies = [...snapshot.companies.values()]
    .filter((company) => company.isReviewed)
    .map((company) => ({
      type: 'company' as const,
      company,
      jobs: snapshot.open.filter((job) => job.companyId === company.id),
    }))
    .filter((page) => page.jobs.length >= LEAST_COMPANY_JOBS)
    .sort(mostJobs);
  const all = new Map(
    [...kinds, ...cities, ...pairs, ...companies].map((page): [string, ListPage] => [
      pagePath(page),
      page,
    ]),
  );
  return { all, kinds, cities, pairs, companies };
}

export type Found =
  | { is: 'page'; page: ListPage }
  /** Had, or may have, a page: its jobs stand on this one now. */
  | { is: 'moved'; to: string }
  /** A real kind, city or company with too few jobs today, and no page that holds them. */
  | { is: 'gone'; name: string }
  | { is: 'unknown' };

/** `knownCompany`: the name of a company we hold under this address, when it has no page today. */
export async function findPage(
  pages: Pages,
  segments: string[],
  knownCompany: (slug: string) => Promise<string | null>,
): Promise<Found> {
  const page = pages.all.get(`${ROOT}/${segments.join('/')}`);
  if (page) return { is: 'page', page };
  const [first = '', second = '', ...more] = segments;
  if (more.length > 0) return { is: 'unknown' };
  if (first === 'companies' && second) {
    const name = await knownCompany(second);
    return name ? { is: 'gone', name: `jobs at ${name}` } : { is: 'unknown' };
  }
  if (first === 'in' && second) {
    const city = cityBySlug.get(second);
    return city ? { is: 'gone', name: `jobs in ${city.name}` } : { is: 'unknown' };
  }
  const kind = kindOfSlug(first);
  if (!kind) return { is: 'unknown' };
  if (!second) return { is: 'gone', name: `${kind.name.toLowerCase()} jobs` };
  const city = cityBySlug.get(second);
  if (!city) return { is: 'unknown' };
  // The jobs that are left are on the page of the kind, or on that of the city.
  for (const to of [pathOf.kind(kind), pathOf.city(city)])
    if (pages.all.has(to)) return { is: 'moved', to };
  return { is: 'gone', name: `${kind.name.toLowerCase()} jobs in ${city.name}` };
}

/** The last day anything on a page changed: a job came to it, or one on it closed. */
export function changedAt(jobs: PageJob[], closed: PageJob[]): number {
  return Math.max(0, ...jobs.map((job) => job.changedAt), ...closed.map((job) => job.changedAt));
}

export function closedOn(page: ListPage, closed: PageJob[]): PageJob[] {
  return closed.filter((job) =>
    page.type === 'company'
      ? job.companyId === page.company.id
      : (!page.kind || job.kind === page.kind.slug) &&
        (!page.city || job.cities.includes(page.city.name)),
  );
}
