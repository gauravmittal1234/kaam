/**
 * A page for each company Rolish has reviewed: what is known of it, each fact with its source,
 * and what its own open jobs add up to. Nothing here is written by AI or guessed. Other modules
 * and routes import from here only.
 */
import { sqlPool } from '@/lib/db/tx';
import { listRates, type AnswerRate } from '@/modules/answers';
import { getCompany, type CompanyRecord } from '@/modules/companies';
import { getCatalogue, WEEKS_KEPT, type CatalogueJob, type Viewer } from '@/modules/job-search';
import { postingSections } from '@/modules/matching';
import { getKnownFacts } from '@/modules/research/known-facts';
import { byWeek, openedAt, ownWords, type Week } from './build';
import { HAS_PAGE, listLinkedIds } from './linked';

export { byTeam, byWeek, mondayOf, openedAt, paySeen, skillsAsked } from './build';
export type { PaySeen, Team, Week } from './build';
export { listLinkedIds } from './linked';

const isNear = (job: CatalogueJob) => job.isInIndia || job.remote !== null;

export interface ListedCompany {
  id: number;
  name: string;
  industry: string | null;
  fundingStage: string | null;
  sizeBand: string | null;
  /** The cities in India with most of its jobs. */
  cities: string[];
  /** Open jobs in India or remote. */
  jobs: number;
  /** Open jobs anywhere. */
  allJobs: number;
  /** Of those here, the ones that fit what this candidate asked for. */
  fits: number;
  /** Opened in the last seven days. */
  thisWeek: number;
  weeks: number[];
  rate: AnswerRate | null;
  isFollowed: boolean;
}

/** An answer to at least half, most within a week: what "answers fast" means here. */
export const answersFast = (rate: AnswerRate | null): boolean =>
  rate !== null &&
  rate.answered * 2 >= rate.people &&
  rate.usualDays !== null &&
  rate.usualDays <= 7;

const LISTED_WEEKS = 8;

/** Every company with a page, the ones with most jobs that fit first. */
export async function listCompanies(
  viewer: Viewer,
  { now = new Date() }: { now?: Date } = {},
): Promise<ListedCompany[]> {
  const [{ rows }, catalogue, rates] = await Promise.all([
    sqlPool().query<{
      id: number;
      name: string;
      industry: string | null;
      funding_stage: string | null;
      size_band: string | null;
    }>(
      `SELECT c.id, c.name, c.industry, c.funding_stage, c.size_band FROM companies c WHERE ${HAS_PAGE}`,
    ),
    getCatalogue(now),
    listRates({ now }),
  ]);
  const jobsOf = new Map<number, CatalogueJob[]>();
  for (const job of catalogue.jobs) {
    const own = jobsOf.get(job.companyId);
    if (own) own.push(job);
    else jobsOf.set(job.companyId, [job]);
  }
  const rateOf = new Map(
    rates.filter((rate) => rate.isShown).map((rate) => [rate.companyId, rate]),
  );
  const week = now.getTime() - 7 * 86_400_000;
  return rows
    .map((row) => {
      const all = jobsOf.get(row.id) ?? [];
      const open = all.filter((job) => job.closedAt === null);
      const near = open.filter(isNear);
      const cities = new Map<string, number>();
      for (const job of near)
        for (const city of job.cities) cities.set(city, (cities.get(city) ?? 0) + 1);
      return {
        id: row.id,
        name: row.name,
        industry: row.industry,
        fundingStage: row.funding_stage,
        sizeBand: row.size_band,
        cities: [...cities].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c),
        jobs: near.length,
        allJobs: open.length,
        fits: near.filter((job) => fitOf(viewer, job) !== null).length,
        thisWeek: near.filter((job) => openedAt(job) >= week).length,
        weeks: byWeek(all, now, LISTED_WEEKS).map((each) => each.opened),
        rate: rateOf.get(row.id) ?? null,
        isFollowed: viewer.followed.has(row.id),
      };
    })
    .sort((a, b) => b.fits - a.fits || b.jobs - a.jobs || a.name.localeCompare(b.name));
}

/** The score of a job that fits what they asked for. Null: outside of it, or never compared. */
export function fitOf(viewer: Viewer, job: CatalogueJob): number | null {
  const own = viewer.scores.get(job.id);
  return own && !own.isOutside && own.state !== 'dismissed' ? own.score : null;
}

export interface WhatItDoes {
  text: string;
  /** "Written by Tidewater" or "From its posting for a Designer". */
  from: string;
  /** Where it can be read. Null: only on Rolish. */
  url: string | null;
  isOutside: boolean;
  at: Date | null;
}

export interface CompanyPage {
  company: CompanyRecord;
  does: WhatItDoes | null;
  /** Open jobs in India or remote, and those elsewhere. */
  near: CatalogueJob[];
  elsewhere: CatalogueJob[];
  weeks: Week[];
  /** Opened and closed again in the weeks shown. */
  closed: number;
  readingSince: number | null;
}

/** Null when there is no such company, or none that Rolish has reviewed. */
export async function getCompanyPage(
  id: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<CompanyPage | null> {
  if (!(await listLinkedIds()).has(id)) return null;
  const [company, catalogue] = await Promise.all([getCompany(id), getCatalogue(now)]);
  if (!company) return null;
  const all = catalogue.jobs.filter((job) => job.companyId === id);
  const open = all.filter((job) => job.closedAt === null);
  return {
    company,
    does: await whatItDoes(company, open, now),
    near: open.filter(isNear),
    elsewhere: open.filter((job) => !isNear(job)),
    weeks: byWeek(all, now, WEEKS_KEPT),
    closed: all.length - open.length,
    readingSince: catalogue.readingSince,
  };
}

/** Postings looked through for a line about the company. They mostly repeat the same one. */
const POSTINGS_READ = 6;

/** In its own words, and never in ours: its team's on Rolish, its website's, or a posting's. */
async function whatItDoes(
  company: CompanyRecord,
  open: CatalogueJob[],
  now: Date,
): Promise<WhatItDoes | null> {
  if (company.about) {
    return {
      text: company.about,
      from: `Written by ${company.name}`,
      url: null,
      isOutside: false,
      at: null,
    };
  }
  const newest = [...open].sort((a, b) => openedAt(b) - openedAt(a)).slice(0, POSTINGS_READ);
  const { rows } = await sqlPool().query<{ id: number; title: string; text: string; seen: Date }>(
    `SELECT id, title, description_text AS text, last_seen_at AS seen FROM roles WHERE id = ANY($1)
     ORDER BY array_position($1, id)`,
    [newest.map((job) => job.id)],
  );
  for (const row of rows) {
    const text = ownWords(company.name, postingSections(row.text ?? ''));
    if (text) {
      return {
        text,
        from: `From its posting for ${row.title}`,
        url: `/matches/${row.id}`,
        isOutside: false,
        at: row.seen,
      };
    }
  }
  // Its own site, as read for somebody's interview: only a line that names the company.
  const host = company.websiteDomain;
  const known = host ? await getKnownFacts(company, now) : [];
  const own = known.find((fact) => {
    const site = URL.canParse(fact.url) ? new URL(fact.url).hostname : '';
    return (
      (site === host || site.endsWith(`.${host}`)) &&
      ownWords(company.name, [
        { title: null, text: /[.!?]$/.test(fact.quote) ? fact.quote : `${fact.quote}.` },
      ])
    );
  });
  return own
    ? { text: own.quote, from: `From ${host}`, url: own.url, isOutside: true, at: own.foundAt }
    : null;
}
