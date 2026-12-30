/**
 * What can be said of a page from its address and its words alone. No page, no network: every
 * rule here is tested by itself. All text is from outside and stays text.
 */
import type { JobDraft } from '../contract';
import { safeLinkedInUrl } from '../linkedin';

export type PageKind = 'job' | 'post' | 'profile' | 'list' | 'unknown' | 'off';

export interface PersonRead {
  name: string;
  title: string;
  company: string;
  /** The one form a profile address is kept in, or empty. */
  profileUrl: string;
  email: string;
}

/** What one click reads. It stays in this browser until the person does something with it. */
export interface PageReading {
  kind: PageKind;
  site: string;
  url: string;
  job: JobDraft | null;
  /** Who wrote the post, whose profile it is, or who hires for the job, when the page says so. */
  person: PersonRead | null;
}

/** The names people use, by the end of the host. */
const SITES: [string, string][] = [
  ['linkedin.com', 'LinkedIn'],
  ['naukri.com', 'Naukri'],
  ['iimjobs.com', 'IIMJobs'],
  ['hirist.tech', 'Hirist'],
  ['hirist.com', 'Hirist'],
  ['instahyre.com', 'Instahyre'],
  ['foundit.in', 'Foundit'],
  ['cutshort.io', 'Cutshort'],
  ['wellfound.com', 'Wellfound'],
  ['indeed.com', 'Indeed'],
  ['glassdoor.co.in', 'Glassdoor'],
  ['glassdoor.com', 'Glassdoor'],
  ['shine.com', 'Shine'],
  ['timesjobs.com', 'TimesJobs'],
  ['internshala.com', 'Internshala'],
  ['apna.co', 'Apna'],
  ['workindia.in', 'WorkIndia'],
  ['builtin.com', 'Built In'],
  ['ycombinator.com', 'Y Combinator'],
  ['workatastartup.com', 'Work at a Startup'],
];
/** Hiring systems that run the career pages of many companies. */
const SYSTEMS: [string, string][] = [
  ['greenhouse.io', 'Greenhouse'],
  ['lever.co', 'Lever'],
  ['ashbyhq.com', 'Ashby'],
  ['myworkdayjobs.com', 'Workday'],
  ['myworkdaysite.com', 'Workday'],
  ['smartrecruiters.com', 'SmartRecruiters'],
  ['icims.com', 'iCIMS'],
  ['darwinbox.in', 'Darwinbox'],
  ['darwinbox.com', 'Darwinbox'],
  ['keka.com', 'Keka'],
  ['zohorecruit.com', 'Zoho Recruit'],
  ['zohorecruit.in', 'Zoho Recruit'],
  ['freshteam.com', 'Freshteam'],
  ['recruitee.com', 'Recruitee'],
  ['workable.com', 'Workable'],
  ['bamboohr.com', 'BambooHR'],
];
/** Every site and system above, by the end of its host: those the manifest may ask for. */
export const JOB_HOSTS: readonly string[] = [...SITES, ...SYSTEMS].map(([end]) => end);
const under = (host: string, end: string) => host === end || host.endsWith(`.${end}`);
export const isOn = (url: URL, end: string): boolean => under(url.hostname, end);

export function siteName(url: URL): string {
  const known = [...SITES, ...SYSTEMS].find(([end]) => under(url.hostname, end));
  return (known?.[1] ?? url.hostname.replace(/^(www|careers|jobs)\./, '')).slice(0, 60);
}

/** A job site or a hiring system: its own name is never the company that hires. */
export const isBoard = (url: URL): boolean =>
  [...SITES, ...SYSTEMS].some(([end]) => under(url.hostname, end));

const KEPT = new Set(['gh_jid', 'jobid', 'job_id', 'jid', 'jk', 'id', 'currentjobid', 'ashby_jid']);

/** The address without what follows a person around: only what names the job is kept. */
export function plainAddress(url: URL): string {
  if (url.protocol !== 'https:') return '';
  if (isOn(url, 'linkedin.com')) {
    const job =
      /\/jobs\/view\/(?:[^/]*-)?(\d{6,})/.exec(url.pathname)?.[1] ??
      /^\d{6,}$/.exec(url.searchParams.get('currentJobId') ?? '')?.[0];
    if (job) return `https://www.linkedin.com/jobs/view/${job}/`;
    const activity = /activity[:-](\d{10,})/.exec(decodeURIComponent(url.pathname))?.[1];
    if (activity) return postAddress(activity);
  }
  const plain = new URL(url.origin + url.pathname);
  for (const [key, value] of url.searchParams) {
    if (KEPT.has(key.toLowerCase()) && value.length <= 80) plain.searchParams.append(key, value);
  }
  return plain.href.length <= 1000 ? plain.href : '';
}
export const postAddress = (activity: string): string =>
  `https://www.linkedin.com/feed/update/urn:li:activity:${activity}/`;

/** What the address alone says. LinkedIn is told apart by address; other sites by the page. */
export function kindByAddress(url: URL): PageKind | null {
  if (!isOn(url, 'linkedin.com')) return null;
  const path = url.pathname;
  if (safeLinkedInUrl(`${url.origin}${/^\/in\/[^/]+/i.exec(path)?.[0] ?? '/'}`)) return 'profile';
  if (/^\/jobs\/view\//.test(path) || url.searchParams.has('currentJobId')) return 'job';
  if (/^\/(posts|feed\/update|pulse)\//.test(path)) return 'post';
  if (/^\/jobs(\/|$)/.test(path)) return 'list';
  return 'unknown';
}

const line = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);
export const tidy = line;

/** Paragraphs and lists, without the empty space a page leaves between them. */
export function tidyText(text: string, max: number): string {
  return text
    .replace(/\r/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/^•\n+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
    .trim();
}

export function profileOf(href: string): string {
  const [, profile] = /^(https:\/\/[^/?#]+\/in\/[^/?#]+)/i.exec(href) ?? [];
  return safeLinkedInUrl(profile) ?? '';
}

const EXPERIENCE =
  /\b\d{1,2}(?:\.\d)?\s*(?:\+|(?:-|–|—|to)\s*\d{1,2}(?:\.\d)?\s*\+?)?\s*(?:years?|yrs?)\b\.?/i;
export const experienceIn = (text: string): string => line(EXPERIENCE.exec(text)?.[0] ?? '', 80);

const PAY =
  /(?:₹|\b(?:rs\.?|inr)\s?)\s*\d[\d,.]*\s*(?:lpa|lakhs?|lacs?|l|cr|k)?(?:\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*\d[\d,.]*\s*(?:lpa|lakhs?|lacs?|l|cr|k)?)?(?:\s*(?:\/|per|a|p\.?)\s*(?:annum|year|month|a\.?|m\.?)\b)?|\b\d{1,3}(?:\.\d+)?\s*(?:-|–|to)?\s*(?:\d{1,3}(?:\.\d+)?)?\s*(?:lpa|(?:lakhs?|lacs?)\s*(?:p\.?\s?a\.?|per annum|a year))/i;
export const payInText = (text: string): string => line(PAY.exec(text)?.[0] ?? '', 80);

/** "Not disclosed" is no pay, however a site words it. */
export const payOrNone = (text: string): string =>
  /\d/.test(text) ? line(text.replace(/\((?:employer|glassdoor)[^)]*\)/i, ''), 80) : '';

const EMAIL = /\b[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9-]{1,63}\.)+[a-z]{2,24}\b/i;
export const emailIn = (text: string): string => (EMAIL.exec(text)?.[0] ?? '').toLowerCase();

/** "Head of Product at Brindlecart | Speaker" */
export function companyInHeadline(headline: string): string {
  const [, name] =
    /(?:\bat\b|@)\s*([^|•·,;()\n]{2,60}?)(?=\s*(?:[|•·,;()\n]|\s[-–—]\s|$))/i.exec(headline) ?? [];
  return line(name ?? '', 120);
}
/** The part of a headline that names what they do. */
export const titleInHeadline = (headline: string): string =>
  line(headline.split(/\s+(?:at|@)\s+|\s*[|•·]\s*/i)[0] ?? '', 200);

// --- profiles -------------------------------------------------------------------------------

const KINDS =
  '(?:full-time|part-time|self-employed|freelance|contract|internship|apprenticeship|trainee|seasonal|permanent)';
const NOW = /\b(?:19|20)\d\d\s*[-–—]\s*present\b/i;
const WITH_KIND = new RegExp(`\\s*·\\s*${KINDS}\\b.*$`, 'i');
const ONLY_KIND = new RegExp(`^${KINDS}$`, 'i');
const HOW_LONG = new RegExp(`^(?:${KINDS}\\s*·\\s*)?\\d+\\s*(?:yrs?|mos?)\\b[^-–—]*$`, 'i');
/**
 * The job somebody has now, from the lines under "Experience": the first with "Present" in its
 * dates. One job says title, company, dates. Several at one company say the company and how long,
 * then each title with its dates.
 */
export function currentJobIn(lines: readonly string[]): { title: string; company: string } {
  const at = lines.findIndex((item) => NOW.test(item));
  if (at < 1) return { title: '', company: '' };
  const above = lines[at - 1] ?? '';
  const named = (title: string | undefined, company: string | undefined) => ({
    title: line(title ?? '', 200),
    company: line(company ?? '', 120),
  });
  if (WITH_KIND.test(above)) return named(lines[at - 2], above.replace(WITH_KIND, ''));
  for (let long = at - 1; long >= Math.max(1, at - 4); long -= 1) {
    if (!HOW_LONG.test(lines[long] ?? '')) continue;
    const titles = lines.slice(long + 1, at).filter((item) => !ONLY_KIND.test(item));
    return named(titles.at(-1), lines[long - 1]);
  }
  return named(lines[at - 2], above);
}
/** Where they were, or are leaving, is not where they work. */
export const isPastInHeadline = (headline: string): boolean =>
  /^\W*(?:ex|former(?:ly)?|previously|past)\b/i.test(headline);

// --- hiring posts ---------------------------------------------------------------------------

const CITIES = [
  ...['Bengaluru', 'Bangalore', 'Mumbai', 'Navi Mumbai', 'Thane', 'Pune', 'Hyderabad', 'Chennai'],
  ...['Delhi', 'New Delhi', 'Delhi NCR', 'Gurgaon', 'Gurugram', 'Noida', 'Kolkata', 'Ahmedabad'],
  ...['Jaipur', 'Indore', 'Kochi', 'Coimbatore', 'Chandigarh', 'Lucknow', 'Nagpur', 'Surat'],
  ...['Vadodara', 'Bhubaneswar', 'Trivandrum', 'Mysuru', 'Goa'],
];
const ROLE_WORD =
  /\b(manager|engineer|developer|designer|analyst|lead|head|director|associate|executive|consultant|specialist|architect|scientist|intern|marketer|recruiter|writer|officer|partner|president|vp|founder|accountant|administrator|coordinator|researcher|strategist|representative|pm|sde|product|operations|sales|marketing|growth|finance)s?\b/i;

const stripped = (text: string) =>
  line(
    text
      .replace(/#(?=\w)/g, '')
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
      .replace(/^[\s:–—•*-]+|[\s:–—•*!.,-]+$/g, ''),
    200,
  );
/** "Role: Growth Manager", as many posts lay it out. */
function labelled(text: string, names: string): string {
  const pattern = new RegExp(`^[^\\p{L}\\n]*(?:${names})\\s*[:–—-]\\s*(.{2,160})$`, 'imu');
  return stripped(pattern.exec(text)?.[1] ?? '');
}

function titleInPost(text: string): string {
  const said = labelled(
    text,
    'job title|role|position|title|designation|opening|we.?re hiring|hiring',
  );
  if (said && ROLE_WORD.test(said)) return said.split(/\s+(?:at|in|for)\s+(?=\p{Lu})/u)[0] ?? '';
  const asks =
    /\b(?:hiring|looking for|look for|searching for|in search of|opening for|need|recruiting)(?:\s+(?:for|to hire|our|my|the|an?|first|next|another|experienced|strong|new|someone|two|three|few|several|\d+))*\s+([^\n.!?]{3,120})/giu;
  for (const [, found] of text.matchAll(asks)) {
    const title = stripped(
      (found ?? '').split(
        /\s+(?:at|in|for|to|who|with|based|on|from|as|and join)\s+|\s*[,(|:]\s*|\s+[-–—]\s+/i,
      )[0] ?? '',
    );
    if (title.length >= 2 && title.length <= 90 && ROLE_WORD.test(title)) return title;
  }
  return '';
}

function companyInPost(text: string, headline: string): string {
  const said = labelled(text, 'company|organi[sz]ation|employer');
  if (said) return line(said, 120);
  const own = companyInHeadline(headline);
  // The name in the post counts when it starts with a capital right after "at" or "join".
  const [, named] =
    /\b(?:[Aa]t|[Jj]oin(?:ing)?(?: us at| the team at)?|@)\s+(\p{Lu}[\p{L}\p{N}&.']*(?:\s+\p{Lu}[\p{L}\p{N}&.']*){0,3})/u.exec(
      text,
    ) ?? [];
  if (own && (!named || text.toLowerCase().includes(own.toLowerCase()))) return own;
  return line((named ?? own).replace(/[.']+$/, ''), 120);
}

function placesInPost(text: string): string {
  const said = labelled(text, 'job location|locations?|place|based in|where');
  if (said) return line(said.replace(/\s*(?:\/|\||,| or | and )\s*/g, '; '), 400);
  const found = CITIES.filter((city) => new RegExp(`\\b${city}\\b`, 'i').test(text));
  // "New Delhi" is not also "Delhi".
  return found
    .filter((city) => !found.some((other) => other !== city && other.includes(city)))
    .slice(0, 6)
    .join('; ');
}

const APPLY =
  /\b(apply|applying|send (?:me |us |in |across )?(?:your|an?|the)|share (?:your|an?)|drop (?:me |your|an?)|e-?mail|dm|message me|reach out|write to|whats ?app|comment)\b/i;
/** The lines that say how to apply, as they were written. */
function applyInPost(text: string): string {
  const lines = text
    .split(/\n+|(?<=[.!?])\s+(?=\p{Lu})/u)
    .map((part) => part.trim())
    .filter((part) => APPLY.test(part) || EMAIL.test(part));
  return line(lines.slice(0, 3).join(' '), 600);
}

export const modeIn = (text: string): JobDraft['workMode'] =>
  /\b(?:fully |100% )?remote\b|\bwork from home\b|\bwfh\b/i.test(text) &&
  !/\bnot? (?:a )?remote\b|\bhybrid\b|\bon-?site\b/i.test(text)
    ? 'remote'
    : /\b(?:on-?site|work from office|wfo|in-office)\b/i.test(text)
      ? 'office'
      : 'unstated';

export const typeIn = (text: string): JobDraft['jobType'] =>
  /\bintern(?:ship)?\b/i.test(text)
    ? 'internship'
    : /\bpart[\s-_]?time\b/i.test(text)
      ? 'part_time'
      : /\b(?:contract(?:or|ual)?|fixed term|temporary|freelance)\b/i.test(text)
        ? 'contract'
        : /\bfull[\s-_]?time\b/i.test(text)
          ? 'full_time'
          : 'unstated';

/** A hiring post as a job, for the person to check. What the post does not say stays empty. */
export function jobFromPost(post: {
  text: string;
  headline: string;
  link: string;
  url: string;
  site: string;
}): JobDraft {
  const { text, headline, site, url } = post;
  return {
    title: titleInPost(text),
    company: companyInPost(text, headline),
    places: placesInPost(text),
    workMode: modeIn(text),
    jobType: typeIn(text),
    pay: payInText(text),
    experience: experienceIn(text),
    description: tidyText(text, 30_000),
    link: post.link,
    source: { site, url, isPost: true, howToApply: applyInPost(text) },
  };
}

// --- job pages ------------------------------------------------------------------------------

/**
 * IIMJobs and Hirist write everything in the title: "Meesho - Senior Product Manager - Supply
 * (5-8 yrs)". The first part is the company only when no other place on the page names one.
 */
export function splitBoardTitle(title: string): {
  title: string;
  company: string;
  experience: string;
} {
  const [, years] = /\((\d{1,2}\s*-\s*\d{1,2}\s*(?:yrs?|years?))\)\s*$/i.exec(title) ?? [];
  const rest = line(years ? title.slice(0, title.lastIndexOf('(')) : title, 200);
  const parts = rest.split(/\s+[-–]\s+/);
  const isNamed = parts.length > 1 && !ROLE_WORD.test(parts[0] ?? '');
  return {
    title: isNamed ? parts.slice(1).join(' - ') : rest,
    company: isNamed ? line(parts[0] ?? '', 120) : '',
    experience: years ? line(years.replace(/\s*-\s*/, ' to ').replace(/yrs?/i, 'years'), 80) : '',
  };
}

type Json = Record<string, unknown>;
const isJson = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : isJson(value) && value !== null
      ? text(value.name)
      : '';

/** Every JobPosting in one block of structured data, wherever it was put. */
export function postingsIn(data: unknown, depth = 0): Json[] {
  if (depth > 5) return [];
  if (Array.isArray(data)) return data.slice(0, 200).flatMap((item) => postingsIn(item, depth + 1));
  if (!isJson(data)) return [];
  if (listOf(data['@type']).some((type) => /(^|\/)JobPosting$/.test(String(type)))) return [data];
  return ['@graph', 'mainEntity', 'itemListElement', 'item'].flatMap((key) =>
    postingsIn(data[key], depth + 1),
  );
}

const money = (value: unknown): number | null => {
  const amount = Number(String(value ?? '').replace(/[,\s]/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};
const PERIOD: Record<string, string> = {
  ...{ YEAR: 'a year', ANNUAL: 'a year', MONTH: 'a month', WEEK: 'a week', DAY: 'a day' },
  HOUR: 'an hour',
};
const SIGN: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };

/** "₹18,00,000 to ₹25,00,000 a year". Empty when the page gives no figure or no known currency. */
function payOf(salary: unknown): string {
  if (typeof salary === 'string') return payOrNone(salary);
  if (!isJson(salary)) return '';
  const value = isJson(salary.value) ? salary.value : salary;
  const sign = SIGN[text(salary.currency ?? value.currency).toUpperCase()];
  const low = money(value.minValue ?? value.value ?? salary.value);
  const high = money(value.maxValue);
  if (!sign || (low === null && high === null)) return '';
  const write = (amount: number) =>
    `${sign}${amount.toLocaleString(sign === '₹' ? 'en-IN' : 'en-US')}`;
  const range =
    low !== null && high !== null && high > low
      ? `${write(low)} to ${write(high)}`
      : write((low ?? high) as number);
  const period = PERIOD[text(value.unitText ?? salary.unitText).toUpperCase()];
  return line(period ? `${range} ${period}` : range, 80);
}

function placeOf(location: unknown): string {
  if (typeof location === 'string') return line(location, 200);
  if (!isJson(location)) return '';
  const address = location.address ?? location;
  if (typeof address === 'string') return line(address, 200);
  if (!isJson(address)) return '';
  const names = ['addressLocality', 'addressRegion', 'addressCountry'].map((key) =>
    line(text(address[key]), 80),
  );
  // The state says nothing more once the city is known; "IN" is not a place to show.
  const [city, region, country] = names;
  if (city) return city;
  return region || (country && country.length > 2 ? country : country === 'IN' ? 'India' : '');
}

function experienceOf(value: unknown): string {
  if (typeof value === 'string') return experienceIn(value) || line(value, 80);
  if (!isJson(value)) return '';
  const months = money(value.monthsOfExperience);
  return months ? `${Math.round((months / 12) * 10) / 10}+ years` : '';
}

/** One JobPosting, with its description still as the HTML that the caller turns into text. */
export function readPosting(posting: Json): Omit<JobDraft, 'source' | 'link'> {
  const isRemote = /TELECOMMUTE/i.test(text(posting.jobLocationType));
  const types = listOf(posting.employmentType).map(text).join(' ');
  return {
    title: line(text(posting.title ?? posting.name), 200),
    company: line(text(posting.hiringOrganization), 120),
    places: line(
      [...new Set(listOf(posting.jobLocation).slice(0, 12).map(placeOf).filter(Boolean))].join(
        '; ',
      ),
      400,
    ),
    workMode: isRemote ? 'remote' : 'unstated',
    jobType: typeIn(types.replace(/_/g, ' ')),
    pay: payOf(posting.baseSalary ?? posting.estimatedSalary),
    experience: experienceOf(posting.experienceRequirements),
    description: text(posting.description),
  };
}
