import { sqlPool } from '@/lib/db/tx';
import { isForEveryone } from '@/lib/job-boards';
import { getCompanyLogos } from '@/modules/companies';
import { openedAt } from '@/modules/company-pages';
import { getCatalogue, type Catalogue, type CatalogueJob } from '@/modules/job-search';
import { isRealRoleSql } from './fictional';
import { kindOf } from './kinds';
import { listPostedIds } from './posted';

/**
 * The jobs the public pages may show, kept in memory between requests. All of it is what
 * companies publish: a job somebody added for themselves is not in the catalogue, and nothing
 * here reads a candidate.
 */
export interface PageJob {
  id: number;
  title: string;
  companyId: number;
  companyName: string;
  kind: string | null;
  cities: string[];
  isRemote: boolean;
  yearsMin: number | null;
  skills: string[];
  /** The pay is stated in the posting, in whatever currency. */
  isPayStated: boolean;
  pay: CatalogueJob['pay'];
  openedAt: number;
  closedAt: number | null;
  /** When this page's facts about it last changed: it came to us, or it closed. */
  changedAt: number;
  /** The company's own posting. Null: a job posted on Rolish, which has its page there. */
  applyUrl: string | null;
  isPostedHere: boolean;
  level: number;
  words: string;
}

export interface PageCompany {
  id: number;
  slug: string;
  name: string;
  /** Reviewed by Rolish and not on hold: only then has it a page. */
  isReviewed: boolean;
  logo: string | null;
  /** When its job board was last read to the end. */
  readAt: number | null;
}

export interface Snapshot {
  version: string;
  /** The oldest of the readings used: "read from the job boards on" is true for every job. */
  readFrom: number | null;
  readTo: number | null;
  open: PageJob[];
  /** Closed within the weeks the catalogue keeps. */
  closed: PageJob[];
  companies: Map<number, PageCompany>;
  bySlug: Map<string, PageCompany>;
}

/** A board nobody could read for this long says nothing about today. */
export const FRESH_DAYS = 7;
const DAY = 86_400_000;
const LOOK_AGAIN_MS = 20_000;

export const slugOf = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const isShown = (job: CatalogueJob) =>
  job.provider !== 'manual' &&
  isForEveryone(job.provider) &&
  job.isCompanyReviewed &&
  (job.isInIndia || job.remote === 'india');

/** A link out is an ordinary web address, or it is no link. */
const plainLink = (url: string | undefined): string | null =>
  url && URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) ? url : null;

let held: { snapshot: Snapshot; key: string; at: number } | null = null;
let reading: Promise<Snapshot> | null = null;

export async function getSnapshot(now: Date = new Date()): Promise<Snapshot> {
  if (held && now.getTime() >= held.at && now.getTime() - held.at < LOOK_AGAIN_MS)
    return held.snapshot;
  reading ??= look(now).finally(() => {
    reading = null;
  });
  return reading;
}

/** For tests: the next page reads everything again. */
export function forgetSnapshot(): void {
  held = null;
}

async function look(now: Date): Promise<Snapshot> {
  const [catalogue, { rows: runs }, posted] = await Promise.all([
    getCatalogue(now),
    sqlPool().query<{ company_id: number; at: Date }>(
      `SELECT company_id, max(finished_at) AS at FROM role_sync_runs
       WHERE status = 'succeeded' GROUP BY company_id`,
    ),
    listPostedIds(now),
  ]);
  // Which boards count as fresh changes with the clock as well as with the data.
  const since = now.getTime() - FRESH_DAYS * DAY;
  const readAt = new Map(runs.map((run) => [run.company_id, run.at.getTime()]));
  const key = [
    catalogue.version,
    posted.join(','),
    ...[...readAt].map(([id, at]) => `${id}:${at}:${at >= since}`),
  ].join('/');
  if (held?.key !== key)
    held = { snapshot: await read(catalogue, readAt, since, new Set(posted)), key, at: 0 };
  held.at = now.getTime();
  return held.snapshot;
}

async function read(
  catalogue: Catalogue,
  readAt: Map<number, number>,
  since: number,
  posted: Set<number>,
): Promise<Snapshot> {
  // A role posted here is on these pages only while its company lets it be.
  const isFresh = (job: CatalogueJob) =>
    job.provider === 'kaam' ? posted.has(job.id) : (readAt.get(job.companyId) ?? 0) >= since;
  const candidates = catalogue.jobs.filter((job) => isShown(job) && isFresh(job));
  const { rows: links } = await sqlPool().query<{ id: number; apply_url: string }>(
    `SELECT r.id, r.apply_url FROM roles r INNER JOIN companies c ON c.id = r.company_id
     WHERE r.id = ANY($1) AND ${isRealRoleSql('r', 'c')}`,
    [candidates.map((job) => job.id)],
  );
  const linkOf = new Map(links.map((row) => [row.id, row.apply_url]));
  const jobs = candidates.filter((job) => linkOf.has(job.id));
  const firstOf = new Map(jobs.map((job) => [job.companyId, job]));
  const companyIds = [...firstOf.keys()];
  const logos = await getCompanyLogos(companyIds);
  const all = jobs.map((job): PageJob => {
    const isPostedHere = job.provider === 'kaam';
    return {
      id: job.id,
      title: job.title,
      companyId: job.companyId,
      companyName: job.companyName,
      kind: kindOf(job.title),
      cities: job.cities,
      isRemote: job.remote === 'india' || job.workMode === 'remote',
      yearsMin: job.yearsMin,
      skills: job.skills,
      isPayStated: job.pay !== null && (job.pay.min !== null || job.pay.max !== null),
      pay: job.pay,
      openedAt: openedAt(job),
      closedAt: job.closedAt,
      changedAt: Math.max(job.firstSeenAt, job.closedAt ?? 0),
      applyUrl: isPostedHere ? null : plainLink(linkOf.get(job.id)),
      isPostedHere,
      level: job.level,
      words: job.words,
    };
  });
  const companies = new Map<number, PageCompany>();
  const bySlug = new Map<string, PageCompany>();
  // The older company keeps the plain address when two have the same name.
  for (const id of companyIds.sort((a, b) => a - b)) {
    const { companyName: name, isCompanyReviewed: isReviewed } = firstOf.get(id)!;
    const plain = slugOf(name) || `company-${id}`;
    const slug = bySlug.has(plain) ? `${plain}-${id}` : plain;
    const company = {
      id,
      slug,
      name,
      isReviewed,
      // The app's address for it, as one of the website's.
      logo: logos.get(id)?.replace(/^.*\/(\w+)$/, '/open-jobs/files/logo/$1.webp') ?? null,
      readAt: readAt.get(id) ?? null,
    };
    companies.set(id, company);
    bySlug.set(slug, company);
  }
  const open = all
    .filter((job) => job.closedAt === null)
    .sort((a, b) => b.openedAt - a.openedAt || a.id - b.id);
  const readings = [...new Set(open.filter((job) => !job.isPostedHere).map((job) => job.companyId))]
    .map((id) => readAt.get(id))
    .filter((at) => at !== undefined);
  return {
    version: `${catalogue.version}/${[...posted].join('.')}/${readings.length}/${Math.min(...readings)}/${Math.max(...readings)}`,
    readFrom: readings.length ? Math.min(...readings) : null,
    readTo: readings.length ? Math.max(...readings) : null,
    open,
    closed: all.filter((job) => job.closedAt !== null),
    companies,
    bySlug,
  };
}
