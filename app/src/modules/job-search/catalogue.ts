import type { Engagement, WorkMode } from '@/lib/engagement';
import { sqlPool } from '@/lib/db/tx';
import { companyIsReviewedSql, companyMayBeWrittenToSql } from '@/modules/companies';
import { levelOf, roleFamilyOf } from '@/modules/matching';
import type { IndiaFit, RoleProvider } from '@/modules/roles';

/**
 * Every open job Rolish may show to anybody, small enough to keep in memory: no descriptions.
 * Lists, counts and the market are worked out from it, so a filter costs a walk over some
 * thousand rows and no query. Read again as soon as a role, a company or a reading changed.
 *
 * Jobs that closed within the last weeks are in it too, with `closedAt`: only hiring over time
 * reads those. A job somebody added for themselves is never in it.
 */
export interface CatalogueJob {
  id: number;
  companyId: number;
  companyName: string;
  /** Reviewed by Rolish and not on hold. Only then does it have a page of its own. */
  isCompanyReviewed: boolean;
  mayBeWrittenTo: boolean;
  unreviewedDomain: string | null;
  title: string;
  department: string | null;
  /** The kind of work the title names, as matching reads it. Null: none we know. */
  family: string | null;
  level: number;
  yearsMin: number | null;
  skills: string[];
  engagement: Engagement | null;
  contractMonths: number | null;
  employmentType: string | null;
  workMode: WorkMode | null;
  /** Indian cities across the postings of this job. */
  cities: string[];
  /** The places as written, for a job outside India. */
  places: string[];
  isInIndia: boolean;
  remote: 'india' | 'unclear' | null;
  /** In milliseconds, like the two below. */
  postedAt: number | null;
  firstSeenAt: number;
  closedAt: number | null;
  pay: { min: number | null; max: number | null; currency: string; interval: string } | null;
  /** The stated pay in rupees a year, where it is stated so that it can be. */
  payLowInr: number | null;
  payTopInr: number | null;
  industry: string | null;
  fundingStage: string | null;
  sizeBand: string | null;
  provider: RoleProvider;
  /** Title, team, company and places in small letters, each word after a space. */
  words: string;
}

export interface Catalogue {
  jobs: CatalogueJob[];
  open: CatalogueJob[];
  byId: Map<number, CatalogueJob>;
  /** When Rolish first read any of them. Before it, only what was still open is known. */
  readingSince: number | null;
  version: string;
}

/** How far back a closed job is kept. */
export const WEEKS_KEPT = 12;
/** Read again at least this often, whatever the version says. */
const OLDEST_MS = 10 * 60_000;

/** "C++", "Node.js" and "R&D" stay words; other signs part them. */
export const plainWords = (text: string): string =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#.&]+/gu, ' ')
    .replace(/\.(?= |$)/g, '')
    .trim()}`;

/** Rupees a year. Pay by the month counts twelve times; anything shorter says nothing of a year. */
function yearly(pay: CatalogueJob['pay'], engagement: Engagement | null, amount: number | null) {
  if (!pay || amount === null || pay.currency !== 'INR') return null;
  if (engagement === 'contract' || engagement === 'project') return null;
  return pay.interval === 'year' ? amount : pay.interval === 'month' ? amount * 12 : null;
}

let held: { catalogue: Catalogue; at: number } | null = null;
let reading: Promise<Catalogue> | null = null;

/** Changes with anything the catalogue shows. Every part of it comes from an index. */
async function readVersion(): Promise<string> {
  const { rows } = await sqlPool().query<{ version: string }>(
    `SELECT concat_ws('/',
       current_database(),
       (SELECT max(updated_at) FROM roles),
       (SELECT count(*) FROM roles WHERE closed_at IS NULL),
       (SELECT max(updated_at) FROM companies),
       (SELECT count(*) FROM companies WHERE deleted_at IS NULL),
       (SELECT max(updated_at) FROM role_facts)) AS version`,
  );
  return rows[0]?.version ?? '';
}

export async function getCatalogue(now: Date = new Date()): Promise<Catalogue> {
  const version = await readVersion();
  if (held && held.catalogue.version === version && now.getTime() - held.at < OLDEST_MS) {
    return held.catalogue;
  }
  // Several pages asking at once share one reading.
  reading ??= readAll(version, now)
    .then((catalogue) => {
      held = { catalogue, at: now.getTime() };
      return catalogue;
    })
    .finally(() => {
      reading = null;
    });
  return reading;
}

interface RoleRow {
  id: number;
  company_id: number;
  company_name: string;
  is_reviewed: boolean;
  may_write: boolean;
  domain: string | null;
  title: string;
  department: string | null;
  years_min: number | null;
  skills: string[] | null;
  engagement: Engagement | null;
  contract_months: number | null;
  employment_type: string | null;
  work_mode: WorkMode | null;
  india_fit: IndiaFit;
  posted_at: Date | null;
  first_seen_at: Date;
  closed_at: Date | null;
  duplicate_of: number | null;
  pay_min: number | null;
  pay_max: number | null;
  pay_currency: string | null;
  pay_interval: string | null;
  industry: string | null;
  funding_stage: string | null;
  size_band: string | null;
  provider: RoleProvider;
}

async function readAll(version: string, now: Date): Promise<Catalogue> {
  const since = new Date(now.getTime() - WEEKS_KEPT * 7 * 86_400_000);
  const shown = `r.owner_user_id IS NULL AND r.provider <> 'direct'
    AND (r.closed_at IS NULL OR coalesce(r.posted_at, r.first_seen_at) >= $1)`;
  const [roles, places] = await Promise.all([
    sqlPool().query<RoleRow>(
      `SELECT r.id, r.company_id, c.name AS company_name, ${companyIsReviewedSql('c')} AS is_reviewed,
              ${companyMayBeWrittenToSql('c')} AS may_write,
              coalesce(c.email_domain, c.website_domain) AS domain, r.title, r.department,
              f.years_min, f.skills, r.engagement, r.contract_months, r.employment_type,
              p.work_mode, r.india_fit, r.posted_at, r.first_seen_at, r.closed_at,
              r.duplicate_of_role_id AS duplicate_of, r.pay_min, r.pay_max, r.pay_currency,
              r.pay_interval, c.industry, c.funding_stage, c.size_band, r.provider
       FROM roles r
       INNER JOIN companies c ON c.id = r.company_id AND c.deleted_at IS NULL AND NOT c.is_private
       LEFT JOIN role_facts f ON f.role_id = r.id
       LEFT JOIN posted_roles p ON p.role_id = r.id
       WHERE ${shown}
       ORDER BY r.id`,
      [since],
    ),
    sqlPool().query<{ role_id: number; name: string; city: string | null }>(
      `SELECT l.role_id, l.name, l.india_city AS city
       FROM role_locations l INNER JOIN roles r ON r.id = l.role_id
       WHERE l.deleted_at IS NULL AND ${shown}
       ORDER BY l.role_id, l.position`,
      [since],
    ),
  ]);
  const placesOf = new Map<number, { name: string; city: string | null }[]>();
  for (const { role_id, name, city } of places.rows) {
    const list = placesOf.get(role_id);
    if (list) list.push({ name, city });
    else placesOf.set(role_id, [{ name, city }]);
  }
  // Identical postings are one job, in every place that any of them names.
  const others = new Map<number, RoleRow[]>();
  for (const row of roles.rows) {
    if (row.duplicate_of === null || row.closed_at !== null) continue;
    others.set(row.duplicate_of, [...(others.get(row.duplicate_of) ?? []), row]);
  }
  const jobs = roles.rows.flatMap((row): CatalogueJob[] => {
    if (row.duplicate_of !== null) return [];
    const group = [row, ...(others.get(row.id) ?? [])];
    const all = group.flatMap((each) => placesOf.get(each.id) ?? []);
    const fits = group.map((each) => each.india_fit);
    const pay =
      row.pay_currency && row.pay_interval
        ? {
            min: row.pay_min,
            max: row.pay_max,
            currency: row.pay_currency,
            interval: row.pay_interval,
          }
        : null;
    const cities = [...new Set(all.flatMap(({ city }) => (city ? [city] : [])))].sort();
    const names = [...new Set(all.map(({ name }) => name))];
    const remote = fits.includes('remote_india')
      ? ('india' as const)
      : fits.includes('remote_unclear')
        ? ('unclear' as const)
        : null;
    return [
      {
        id: row.id,
        companyId: row.company_id,
        companyName: row.company_name,
        isCompanyReviewed: row.is_reviewed,
        mayBeWrittenTo: row.may_write,
        unreviewedDomain: row.may_write ? null : row.domain,
        title: row.title,
        department: row.department,
        family: roleFamilyOf(row.title),
        level: levelOf(row.title),
        yearsMin: row.years_min,
        skills: row.skills ?? [],
        engagement: row.engagement,
        contractMonths: row.contract_months,
        employmentType: row.employment_type,
        workMode: row.work_mode,
        cities,
        places: names,
        isInIndia: fits.includes('india') || fits.includes('remote_india'),
        remote,
        postedAt: row.posted_at?.getTime() ?? null,
        firstSeenAt: row.first_seen_at.getTime(),
        closedAt: row.closed_at?.getTime() ?? null,
        pay,
        payLowInr: yearly(pay, row.engagement, row.pay_min ?? row.pay_max),
        payTopInr: yearly(pay, row.engagement, row.pay_max ?? row.pay_min),
        industry: row.industry,
        fundingStage: row.funding_stage,
        sizeBand: row.size_band,
        provider: row.provider,
        words: plainWords(
          [
            row.title,
            row.department ?? '',
            row.company_name,
            ...cities,
            ...names,
            remote ? 'remote' : '',
          ].join(' '),
        ),
      },
    ];
  });
  const open = jobs.filter((job) => job.closedAt === null);
  return {
    jobs,
    open,
    byId: new Map(jobs.map((job) => [job.id, job])),
    readingSince:
      jobs.length > 0
        ? jobs.reduce((least, job) => Math.min(least, job.firstSeenAt), Infinity)
        : null,
    version,
  };
}
