import { placesText } from '@/lib/places-text';
import { getConfig } from '@/lib/config';
import { sqlPool } from '@/lib/db/tx';
import type { Engagement, WorkMode } from '@/lib/engagement';
import { companyIsReviewedSql } from '@/modules/companies';
import { splitPosted } from '@/modules/hiring/posted-text';
import { indiaCityOf } from '@/modules/roles';
import { nameOf as countryName } from '@/modules/roles/abroad';
import { readRolePlace } from '@/modules/roles/role-place';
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

interface PostedPlace {
  name: string;
  /** Two letters. Null for one posted before places were asked about, that nobody can place. */
  country: string | null;
  /** What stands on its own in an address: "Dubai". Null for a country. */
  town: string | null;
}

export interface PostedJob {
  id: number;
  title: string;
  companyId: number;
  companyName: string;
  website: string | null;
  /** Every place it can be done in, in one line. */
  place: string;
  places: PostedPlace[];
  workMode: WorkMode;
  engagement: Engagement | null;
  contractMonths: number | null;
  pay: { min: number | null; max: number | null; currency: string; interval: string } | null;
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

/** `unlisted`: open for all we know, but it has no page here. It is never called closed. */
export type PostedPage =
  { is: 'open'; job: PostedJob } | { is: 'gone' } | { is: 'unlisted' } | { is: 'unknown' };

function placeOf(name: string): PostedPlace {
  const country = readRolePlace(name)?.country ?? null;
  const isCountry = country !== null && countryName(country) === name;
  return { name, country, town: isCountry ? null : (indiaCityOf(name) ?? name.split(',')[0]!) };
}

/** Asked of the database on every request, so that a role is gone the moment it is closed. */
export async function getPostedPage(id: number, now: Date = new Date()): Promise<PostedPage> {
  const { rows } = await sqlPool().query<{
    may_be_listed: boolean;
    id: number;
    title: string;
    company_id: number;
    company_name: string;
    website: string | null;
    is_closed: boolean;
    location: string;
    places: string[];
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
            r.closed_at IS NOT NULL AS is_closed,
            ARRAY(SELECT l.name FROM role_locations l WHERE l.role_id = r.id
                    AND l.deleted_at IS NULL ORDER BY l.position)::text[] AS places,
            p.work_mode, r.engagement, r.contract_months, r.pay_min, r.pay_max, r.pay_currency,
            r.pay_interval, r.description_text AS text, r.posted_at, r.first_seen_at,
            p.updated_at AS saved_at, p.apply_method, p.apply_link
     ${FROM} WHERE r.id = $1`,
    [id, now],
  );
  const row = rows[0];
  // Every number that was never a role posted here looks the same.
  if (!row) return { is: 'unknown' };
  if (!row.may_be_listed) return { is: row.is_closed ? 'gone' : 'unlisted' };
  const { pay_currency: currency, pay_interval: interval } = row;
  const places = row.places.length > 0 ? row.places : [row.location];
  return {
    is: 'open',
    job: {
      id: row.id,
      title: row.title,
      companyId: row.company_id,
      companyName: row.company_name,
      website: row.website,
      place: placesText(places),
      places: places.map(placeOf),
      workMode: row.work_mode,
      engagement: row.engagement,
      contractMonths: row.contract_months,
      pay:
        currency && interval && (row.pay_min !== null || row.pay_max !== null)
          ? { min: row.pay_min, max: row.pay_max, currency, interval }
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

const oneOrAll = <Item>(items: Item[]) => (items.length === 1 ? items[0] : items);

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
 * sign in first, and Google wants it only for a short application. Null where nobody can say
 * which country a place is in: Google asks for it, and a guess would be made up.
 */
export function jobPosting(job: PostedJob, logo: string | null): Record<string, unknown> | null {
  const unit = job.pay ? UNIT[job.pay.interval] : undefined;
  const { min, max } = job.pay ?? { min: null, max: null };
  const codes = [...new Set(job.places.map(({ country }) => country))];
  if (codes.some((code) => code === null)) return null;
  const countries = codes.map((code) => ({ '@type': 'Country', name: countryName(code!) }));
  const locations = job.places.map(({ town, country }) => ({
    '@type': 'Place',
    address: {
      '@type': 'PostalAddress',
      ...(town ? { addressLocality: town } : {}),
      addressCountry: country,
    },
  }));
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
      ? { jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: oneOrAll(countries) }
      : {
          jobLocation: oneOrAll(locations),
        }),
    ...(job.engagement ? { employmentType: TYPE[job.engagement] } : {}),
    ...(unit
      ? {
          baseSalary: {
            '@type': 'MonetaryAmount',
            currency: job.pay!.currency,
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
