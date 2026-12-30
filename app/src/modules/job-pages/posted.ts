import { getConfig } from '@/lib/config';
import { sqlPool } from '@/lib/db/tx';
import type { Engagement, WorkMode } from '@/lib/engagement';
import { companyIsReviewedSql } from '@/modules/companies';
import { splitPosted } from '@/modules/hiring/posted-text';
import { isRealRoleSql } from './fictional';
import { html, isoDay, type Html } from './html';
import { siteUrl } from './shell';

/**
 * Roles companies post on Rolish itself. Only these have a page of their own and are described
 * to search engines as job postings, and only while the company says so on the role. A job read
 * from a job board never is: it is the company's to list, not ours.
 */

/** A page nobody at the company has looked at for this long is not a promise of a job any more. */
export const LISTED_DAYS = 60;

export interface PostedJob {
  id: number;
  title: string;
  companyId: number;
  companyName: string;
  website: string | null;
  place: string;
  city: string | null;
  workMode: WorkMode;
  engagement: Engagement | null;
  contractMonths: number | null;
  pay: { min: number | null; max: number | null; interval: string } | null;
  description: string;
  skills: string[];
  experience: string | null;
  postedAt: Date;
  /** When it was last saved. */
  savedAt: Date;
  validThrough: Date;
  /** The company's own form, or null: people apply on Rolish. */
  applyLink: string | null;
}

/** Every rule for being listed, for a query with roles `r`, companies `c` and posted_roles `p`. */
function mayBeListedSql(now: string): string {
  // While Rolish is for invited people only, "apply on Rolish" is no way to apply for most.
  const isOpenToAll = getConfig().invitedEmails === null;
  return `r.provider = 'kaam' AND r.owner_user_id IS NULL AND r.closed_at IS NULL
    AND r.india_fit IN ('india', 'remote_india')
    AND c.deleted_at IS NULL AND NOT c.is_private AND ${companyIsReviewedSql('c')}
    AND ${isRealRoleSql('r', 'c')}
    AND p.may_be_listed AND p.updated_at > ${now}::timestamptz - interval '${LISTED_DAYS} days'
    ${isOpenToAll ? '' : `AND p.apply_method = 'link'`}`;
}
const FROM = `FROM posted_roles p
  INNER JOIN roles r ON r.id = p.role_id INNER JOIN companies c ON c.id = p.company_id`;

/** The numbers of all of them, in order. */
export async function listPostedIds(now: Date = new Date()): Promise<number[]> {
  const { rows } = await sqlPool().query<{ id: number }>(
    `SELECT r.id ${FROM} WHERE ${mayBeListedSql('$1')} ORDER BY r.id`,
    [now],
  );
  return rows.map((row) => row.id);
}

export type PostedPage = { is: 'open'; job: PostedJob } | { is: 'gone' } | { is: 'unknown' };

/** Asked of the database on every request, so that a role is gone the moment it is closed. */
export async function getPostedPage(id: number, now: Date = new Date()): Promise<PostedPage> {
  const { rows } = await sqlPool().query<{
    may_be_listed: boolean;
    id: number;
    title: string;
    company_id: number;
    company_name: string;
    website: string | null;
    location: string;
    city: string | null;
    work_mode: WorkMode;
    engagement: Engagement | null;
    contract_months: number | null;
    pay_min: number | null;
    pay_max: number | null;
    pay_currency: string | null;
    pay_interval: string | null;
    text: string;
    posted_at: Date | null;
    first_seen_at: Date;
    saved_at: Date;
    apply_method: string;
    apply_link: string | null;
  }>(
    `SELECT (${mayBeListedSql('$2')}) AS may_be_listed, r.id, r.title, r.company_id,
            c.name AS company_name, c.website_domain AS website, p.location,
            (SELECT l.india_city FROM role_locations l WHERE l.role_id = r.id
               AND l.deleted_at IS NULL AND l.india_city IS NOT NULL
             ORDER BY l.position LIMIT 1) AS city,
            p.work_mode, r.engagement, r.contract_months, r.pay_min, r.pay_max, r.pay_currency,
            r.pay_interval, r.description_text AS text, r.posted_at, r.first_seen_at,
            p.updated_at AS saved_at, p.apply_method, p.apply_link
     ${FROM} WHERE r.id = $1`,
    [id, now],
  );
  const row = rows[0];
  // Every number that was never a role posted here looks the same.
  if (!row) return { is: 'unknown' };
  if (!row.may_be_listed) return { is: 'gone' };
  const isPaid = row.pay_currency === 'INR' && row.pay_interval !== null;
  return {
    is: 'open',
    job: {
      id: row.id,
      title: row.title,
      companyId: row.company_id,
      companyName: row.company_name,
      website: row.website,
      place: row.location,
      city: row.city,
      workMode: row.work_mode,
      engagement: row.engagement,
      contractMonths: row.contract_months,
      pay:
        isPaid && (row.pay_min !== null || row.pay_max !== null)
          ? { min: row.pay_min, max: row.pay_max, interval: row.pay_interval! }
          : null,
      ...splitPosted(row.text),
      postedAt: row.posted_at ?? row.first_seen_at,
      savedAt: row.saved_at,
      validThrough: new Date(row.saved_at.getTime() + LISTED_DAYS * 86_400_000),
      applyLink: row.apply_method === 'link' ? row.apply_link : null,
    },
  };
}

const BULLET = /^\s*(?:[-*•–]|\d{1,2}[.)])\s+/;

/** Plain text as typed, in paragraphs and lists: the same on the page and in its data. */
export function descriptionHtml(text: string): Html {
  const blocks: { isList: boolean; lines: string[] }[] = [];
  for (const paragraph of text.replace(/\r/g, '').split(/\n\s*\n/)) {
    const from = blocks.length;
    for (const raw of paragraph.split('\n')) {
      if (!raw.trim()) continue;
      const isList = BULLET.test(raw);
      const line = raw.replace(isList ? BULLET : /^\s+/, '').trim();
      const last = blocks.length > from ? blocks.at(-1) : undefined;
      if (last?.isList === isList) last.lines.push(line);
      else blocks.push({ isList, lines: [line] });
    }
  }
  return html`${blocks.map(({ isList, lines }) =>
    isList
      ? html`<ul>
          ${lines.map((line) => html`<li>${line}</li>`)}
        </ul>`
      : html`<p>${lines.map((line, index) => html`${index > 0 && html`<br />`}${line}`)}</p>`,
  )}`;
}

/** What the company asked for, below its own words. */
export const askedHtml = (job: PostedJob): Html =>
  html`${job.skills.length > 0 && html`<p>Skills: ${job.skills.join(', ')}</p>`}${
    job.experience && html`<p>Experience: ${job.experience}</p>`
  }`;

const UNIT: Record<string, string> = {
  hour: 'HOUR',
  day: 'DAY',
  week: 'WEEK',
  month: 'MONTH',
  year: 'YEAR',
};
const TYPE: Record<Engagement, string> = {
  full_time: 'FULL_TIME',
  contract: 'CONTRACTOR',
  project: 'TEMPORARY',
};

/**
 * JobPosting, as https://developers.google.com/search/docs/appearance/structured-data/job-posting
 * asks for it. Nothing in it that is not also on the page. `directApply` is left out: people
 * sign in first, and Google wants it only for a short application.
 */
export function jobPosting(job: PostedJob, logo: string | null): Record<string, unknown> {
  const unit = job.pay ? UNIT[job.pay.interval] : undefined;
  const { min, max } = job.pay ?? { min: null, max: null };
  const india = { '@type': 'Country', name: 'India' };
  return {
    '@type': 'JobPosting',
    title: job.title,
    description: `${descriptionHtml(job.description).text}${askedHtml(job).text}`,
    datePosted: isoDay(job.postedAt.getTime()),
    validThrough: job.validThrough.toISOString(),
    identifier: { '@type': 'PropertyValue', name: job.companyName, value: String(job.id) },
    hiringOrganization: {
      '@type': 'Organization',
      name: job.companyName,
      ...(job.website ? { sameAs: `https://${job.website}` } : {}),
      ...(logo ? { logo: `${siteUrl()}${logo}` } : {}),
    },
    ...(job.workMode === 'remote'
      ? { jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: india }
      : {
          jobLocation: {
            '@type': 'Place',
            address: {
              '@type': 'PostalAddress',
              addressLocality: job.city ?? job.place,
              addressCountry: 'IN',
            },
          },
        }),
    ...(job.engagement ? { employmentType: TYPE[job.engagement] } : {}),
    ...(unit
      ? {
          baseSalary: {
            '@type': 'MonetaryAmount',
            currency: 'INR',
            value: {
              '@type': 'QuantitativeValue',
              ...(min !== null && max !== null && min !== max
                ? { minValue: min, maxValue: max }
                : { value: min ?? max }),
              unitText: unit,
            },
          },
        }
      : {}),
  };
}
