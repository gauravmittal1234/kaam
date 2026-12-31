import type { Engagement, WorkMode } from '@/lib/engagement';
import { sqlPool } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { companyIsReviewedSql, companyMayBeWrittenToSql } from '@/modules/companies';
import { levelOf, roleFamilyOf } from '@/modules/matching';
import { abroadOf, type Abroad, type IndiaFit, type RoleProvider } from '@/modules/roles';

/**
 * Every open job Rolish may show to anybody, small enough to keep in memory: no descriptions.
 * Lists, counts and the market are worked out from it, so a filter costs a walk over some
 * thousand rows and no query. What changed since is read again as soon as a role, a company or a
 * reading changed; with many jobs, only what changed.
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
  yearsMax: number | null;
  /** False: it is new or has changed, and its text is read in the next minutes. */
  isRead: boolean;
  skills: string[];
  engagement: Engagement | null;
  contractMonths: number | null;
  employmentType: string | null;
  workMode: WorkMode | null;
  /** Indian cities across the postings of this job. */
  cities: string[];
  /** Cities outside India, each with its country: "London, United Kingdom". */
  citiesAbroad: string[];
  /** Every country the job names, India among them. */
  countries: string[];
  /** All its places to show, for a job outside India: as written where no city is known. */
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
  /** The ones open now, the newest first. */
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

/** For a year, in the currency it is stated in. Pay by the month counts twelve times; anything shorter says nothing of a year. */
export function yearly(
  pay: CatalogueJob['pay'],
  engagement: Engagement | null,
  amount: number | null,
): number | null {
  if (!pay || amount === null) return null;
  if (engagement === 'contract' || engagement === 'project') return null;
  return pay.interval === 'year' ? amount : pay.interval === 'month' ? amount * 12 : null;
}

/** With fewer jobs than this, all of them are read again each time. */
const SMALL = 2000;
/** All of them are read again this often: jobs that closed long ago drop out. */
const WHOLE_MS = 6 * 3_600_000;
/** A round writes the time it began, and may take this long until it is done. */
const OVERLAP_MS = 20 * 60_000;
/** More changes than this are not worth telling apart. */
const MANY_CHANGES = 20_000;
/** With many jobs, a list no older than this is shown while the changes are being read, */
const PATIENCE_MS = 60_000;
/** and they are read no more often than this. */
const REST_MS = 15_000;
/** Read in parts, so that a page asked for meanwhile is not kept waiting. */
const PART = 5000;

interface Held {
  catalogue: Catalogue;
  at: number;
  /** By the clock of the machine: when all was read last, and when anything was. */
  wholeAt: number;
  readAt: number;
  /** The job that each further posting of it stands under. */
  under: Map<number, number>;
}
let held: Held | null = null;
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

export async function getCatalogue(
  now: Date = new Date(),
  { small = SMALL, patience = PATIENCE_MS }: { small?: number; patience?: number } = {},
): Promise<Catalogue> {
  const version = await readVersion();
  if (held && held.catalogue.version === version && now.getTime() - held.at < OLDEST_MS) {
    return held.catalogue;
  }
  const age = held ? Date.now() - held.readAt : Infinity;
  const mayWait =
    held !== null &&
    held.catalogue.jobs.length >= small &&
    isOneDatabase(held.catalogue.version, version) &&
    now.getTime() >= held.at &&
    age < patience;
  if (held && mayWait && (reading || age < REST_MS)) return held.catalogue;
  // Several pages asking at once share one reading.
  reading ??= refresh(version, now, small)
    .then((next) => {
      held = next;
      return next.catalogue;
    })
    .finally(() => {
      reading = null;
    });
  if (held && mayWait) {
    reading.catch((error: unknown) => getLogger().warn('job_search.list_not_read', { err: error }));
    return held.catalogue;
  }
  return reading;
}

/** A version begins with the name of its database: tests have several. */
const isOneDatabase = (a: string, b: string) => a.split('/')[0] === b.split('/')[0];

async function refresh(version: string, now: Date, small: number): Promise<Held> {
  const readAt = Date.now();
  const before = held;
  if (
    before &&
    isOneDatabase(before.catalogue.version, version) &&
    before.catalogue.jobs.length >= small
  ) {
    const isDue = readAt - before.wholeAt >= WHOLE_MS;
    const changed = isDue ? null : await listChanged(new Date(before.readAt - OVERLAP_MS));
    if (changed && changed.length < MANY_CHANGES) {
      const byId = new Map(before.catalogue.byId);
      const under = new Map(before.under);
      const again = new Set<number>();
      for (const { id, keeper } of changed) {
        again
          .add(id)
          .add(keeper)
          .add(under.get(id) ?? id);
        under.delete(id);
      }
      for (const id of again) byId.delete(id);
      await readJobs([...again], now, byId, under);
      const next = built(byId, version);
      if (await isWhole(next)) {
        return { catalogue: next, at: now.getTime(), wholeAt: before.wholeAt, readAt, under };
      }
    }
  }
  const byId = new Map<number, CatalogueJob>();
  const under = new Map<number, number>();
  await readJobs(null, now, byId, under);
  return { catalogue: built(byId, version), at: now.getTime(), wholeAt: readAt, readAt, under };
}

/** The roles that changed since, or whose company or reading did. Those posted here always. */
async function listChanged(since: Date): Promise<{ id: number; keeper: number }[]> {
  const { rows } = await sqlPool().query<{ id: number; keeper: number }>(
    `SELECT id, coalesce(duplicate_of_role_id, id) AS keeper FROM roles WHERE id IN (
       SELECT id FROM roles WHERE updated_at >= $1
       UNION SELECT role_id FROM role_facts WHERE updated_at >= $1
       UNION SELECT r.id FROM roles r INNER JOIN companies c ON c.id = r.company_id
         WHERE c.updated_at >= $1
       UNION SELECT role_id FROM posted_roles)
     LIMIT $2`,
    [since, MANY_CHANGES],
  );
  return rows;
}

const SHOWN = `r.owner_user_id IS NULL AND r.provider <> 'direct'
  AND r.duplicate_of_role_id IS NULL`;
const COMPANY = `INNER JOIN companies c
  ON c.id = r.company_id AND c.deleted_at IS NULL AND NOT c.is_private`;

/** Does it hold the open jobs that the database does? A change that slipped by shows here. */
async function isWhole({ open }: Catalogue): Promise<boolean> {
  const { rows } = await sqlPool().query<{ count: number; sum: string }>(
    `SELECT count(*)::int AS count, coalesce(sum(r.id), 0) AS sum FROM roles r ${COMPANY}
     WHERE ${SHOWN} AND r.closed_at IS NULL`,
  );
  const sum = open.reduce((all, job) => all + job.id, 0);
  return rows[0]?.count === open.length && Number(rows[0].sum) === sum;
}

function built(byId: Map<number, CatalogueJob>, version: string): Catalogue {
  const jobs = [...byId.values()].sort((a, b) => a.id - b.id);
  const open = jobs
    .filter((job) => job.closedAt === null)
    .sort((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0) || b.id - a.id);
  const readingSince =
    jobs.length > 0
      ? jobs.reduce((least, job) => Math.min(least, job.firstSeenAt), Infinity)
      : null;
  return { jobs, open, byId, readingSince, version };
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
  years_max: number | null;
  is_read: boolean;
  skills: string[] | null;
  engagement: Engagement | null;
  contract_months: number | null;
  employment_type: string | null;
  work_mode: WorkMode | null;
  india_fit: IndiaFit;
  posted_at: Date | null;
  first_seen_at: Date;
  closed_at: Date | null;
  pay_min: number | null;
  pay_max: number | null;
  pay_currency: string | null;
  pay_interval: string | null;
  industry: string | null;
  funding_stage: string | null;
  size_band: string | null;
  provider: RoleProvider;
  is_private: boolean;
  is_remote: boolean | null;
}

interface PlaceRow {
  role_id: number;
  name: string;
  city: string | null;
  is_india: boolean;
}

/** One copy of every text and list that many jobs share. */
function sharer() {
  const texts = new Map<string, string>();
  const lists = new Map<string, string[]>();
  const abroad = new Map<string, Abroad>();
  const text = <Text extends string | null>(value: Text): Text => {
    if (value === null) return value;
    const known = texts.get(value);
    if (known === undefined) texts.set(value, value);
    return (known ?? value) as Text;
  };
  const list = (values: string[]): string[] => {
    const key = values.join('\n');
    const known = lists.get(key) ?? values.map(text);
    lists.set(key, known);
    return known;
  };
  const place = (name: string): Abroad => {
    const known = abroad.get(name) ?? abroadOf(name);
    abroad.set(name, known);
    return known;
  };
  return { text, list, place };
}

/** Reads these jobs, or all of them, into `byId`, and their further postings into `under`. */
async function readJobs(
  ids: number[] | null,
  now: Date,
  byId: Map<number, CatalogueJob>,
  under: Map<number, number>,
  { shown, company }: { shown: string; company: string } = { shown: SHOWN, company: COMPANY },
): Promise<void> {
  const since = new Date(now.getTime() - WEEKS_KEPT * 7 * 86_400_000);
  const share = sharer();
  for (let after = 0; ;) {
    const { rows } = await sqlPool().query<RoleRow>(
      `SELECT r.id, r.company_id, c.name AS company_name, ${companyIsReviewedSql('c')} AS is_reviewed,
              ${companyMayBeWrittenToSql('c')} AS may_write,
              coalesce(c.email_domain, c.website_domain) AS domain, r.title, r.department,
              f.years_min, f.years_max, f.skills,
              coalesce(f.content_hash = r.content_hash, false) AS is_read,
              r.engagement, r.contract_months, r.employment_type,
              p.work_mode, r.india_fit, r.posted_at, r.first_seen_at, r.closed_at,
              r.pay_min, r.pay_max, r.pay_currency,
              r.pay_interval, c.industry, c.funding_stage, c.size_band, r.provider,
              r.owner_user_id IS NOT NULL AS is_private, r.is_remote
       FROM roles r ${company}
       LEFT JOIN role_facts f ON f.role_id = r.id
       LEFT JOIN posted_roles p ON p.role_id = r.id
       WHERE ${shown} AND r.id > $2 AND ($3::int[] IS NULL OR r.id = ANY($3::int[]))
         AND (r.closed_at IS NULL OR coalesce(r.posted_at, r.first_seen_at) >= $1)
       ORDER BY r.id LIMIT $4`,
      [since, after, ids, PART],
    );
    const last = rows.at(-1);
    if (!last) return;
    // Identical postings are one job, in every place that any of them names.
    const further = await sqlPool().query<{ id: number; keeper: number; fit: IndiaFit }>(
      `SELECT id, duplicate_of_role_id AS keeper, india_fit AS fit FROM roles
       WHERE duplicate_of_role_id = ANY($1::int[]) AND closed_at IS NULL ORDER BY id`,
      [rows.map((row) => row.id)],
    );
    const groups = new Map(rows.map((row) => [row.id, { ids: [row.id], fits: [row.india_fit] }]));
    for (const { id, keeper, fit } of further.rows) {
      under.set(id, keeper);
      groups.get(keeper)?.ids.push(id);
      groups.get(keeper)?.fits.push(fit);
    }
    const places = await sqlPool().query<PlaceRow>(
      `SELECT role_id, name, india_city AS city, is_india FROM role_locations
       WHERE role_id = ANY($1::int[]) AND deleted_at IS NULL ORDER BY role_id, position`,
      [[...groups.values()].flatMap((group) => group.ids)],
    );
    const placesOf = new Map<number, PlaceRow[]>();
    for (const place of places.rows) {
      const list = placesOf.get(place.role_id);
      if (list) list.push(place);
      else placesOf.set(place.role_id, [place]);
    }
    for (const row of rows) {
      const group = groups.get(row.id)!;
      const all = group.ids.flatMap((id) => placesOf.get(id) ?? []);
      // One that a person added is stored as "elsewhere": what it says decides.
      const fits: IndiaFit[] = row.is_private
        ? [
            all.some((place) => place.is_india) ? 'india' : 'elsewhere',
            row.is_remote ? 'remote_unclear' : 'elsewhere',
          ]
        : group.fits;
      byId.set(row.id, toJob(row, all, fits, share));
    }
    if (rows.length < PART) return;
    after = last.id;
  }
}

/**
 * These jobs, also ones that only one person can see: `ids` must have been read as theirs. Never
 * kept in memory.
 */
export async function loadJobsById(ids: number[], now: Date): Promise<CatalogueJob[]> {
  if (ids.length === 0) return [];
  const byId = new Map<number, CatalogueJob>();
  await readJobs(ids, now, byId, new Map(), {
    shown: 'r.duplicate_of_role_id IS NULL AND r.closed_at IS NULL',
    company: 'INNER JOIN companies c ON c.id = r.company_id AND c.deleted_at IS NULL',
  });
  return [...byId.values()];
}

function toJob(
  row: RoleRow,
  all: PlaceRow[],
  fits: IndiaFit[],
  share: ReturnType<typeof sharer>,
): CatalogueJob {
  const pay =
    row.pay_currency && row.pay_interval
      ? {
          min: row.pay_min,
          max: row.pay_max,
          currency: row.pay_currency,
          interval: row.pay_interval,
        }
      : null;
  const inRupees = pay?.currency === 'INR' ? pay : null;
  const cities = [...new Set(all.flatMap(({ city }) => (city ? [city] : [])))].sort();
  const names = [...new Set(all.map(({ name }) => name))];
  const isInIndia = fits.includes('india') || fits.includes('remote_india');
  const abroad = all.flatMap((place) => (place.is_india ? [] : [share.place(place.name)]));
  const citiesAbroad = [...new Set(abroad.flatMap((place) => place.cities))].sort();
  const countries = [
    ...new Set([...(isInIndia ? ['India'] : []), ...abroad.flatMap((place) => place.countries)]),
  ];
  const places = names.flatMap((name) => {
    const { cities: known } = share.place(name);
    return known.length > 0 ? known : [name];
  });
  const remote = fits.includes('remote_india')
    ? ('india' as const)
    : fits.includes('remote_unclear')
      ? ('unclear' as const)
      : null;
  return {
    id: row.id,
    companyId: row.company_id,
    companyName: share.text(row.company_name),
    isCompanyReviewed: row.is_reviewed,
    mayBeWrittenTo: row.may_write,
    unreviewedDomain: row.may_write ? null : share.text(row.domain),
    title: row.title,
    department: share.text(row.department),
    family: roleFamilyOf(row.title),
    level: levelOf(row.title),
    yearsMin: row.years_min,
    yearsMax: row.years_max,
    isRead: row.is_read,
    skills: share.list(row.skills ?? []),
    engagement: row.engagement,
    contractMonths: row.contract_months,
    employmentType: share.text(row.employment_type),
    workMode: row.work_mode,
    cities: share.list(cities),
    citiesAbroad: share.list(citiesAbroad),
    countries: share.list(countries),
    places: share.list([...new Set(places)]),
    isInIndia,
    remote,
    postedAt: row.posted_at?.getTime() ?? null,
    firstSeenAt: row.first_seen_at.getTime(),
    closedAt: row.closed_at?.getTime() ?? null,
    pay,
    payLowInr: yearly(inRupees, row.engagement, row.pay_min ?? row.pay_max),
    payTopInr: yearly(inRupees, row.engagement, row.pay_max ?? row.pay_min),
    industry: share.text(row.industry),
    fundingStage: share.text(row.funding_stage),
    sizeBand: share.text(row.size_band),
    provider: row.provider,
    words: plainWords(
      [
        row.title,
        row.department ?? '',
        row.company_name,
        ...cities,
        ...names,
        ...citiesAbroad,
        ...countries,
        remote ? 'remote' : '',
      ].join(' '),
    ),
  };
}
