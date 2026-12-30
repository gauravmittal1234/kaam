/**
 * The job sites a person can say they use, and what Rolish does with each. Nothing here signs in,
 * reads or presses anything on them: docs/research/18-applying-on-job-portals.md says why.
 * Safe to import from client components.
 */
export interface JobSiteKind {
  key: string;
  name: string;
  /** Its own domains. A link, and a sender, counts only on one of these or below it. */
  domains: readonly string[];
  /** The path of one job on it. */
  job: RegExp;
  /** The parts of an address after "?" that name the job. All others are dropped: they follow people. */
  keep?: readonly string[];
  /** The one address of a job, where its number is all that counts. */
  one?: (match: RegExpExecArray) => string;
  /** The part of a list's address that names the job which is open beside the list. */
  inList?: { name: string; address: (id: string) => string };
  /** The words of the title stand in the address, so the two can be held against each other. */
  isNamedInLink?: boolean;
  /** The side panel knows its pages. For LinkedIn that also depends on how the panel was built. */
  hasPanel?: boolean;
  /** It says how many applications a day it takes. */
  perDay?: number;
}

export const SITES: readonly JobSiteKind[] = [
  {
    key: 'naukri',
    name: 'Naukri',
    domains: ['naukri.com'],
    job: /^\/job-listings-[a-z0-9-]+-\d{6,}\/?$/i,
    isNamedInLink: true,
    hasPanel: true,
    perDay: 50,
  },
  {
    key: 'linkedin',
    name: 'LinkedIn',
    domains: ['linkedin.com'],
    job: /\/jobs\/view\/(?:[^/]*-)?(\d{6,})\/?$/,
    one: (match) => `https://www.linkedin.com/jobs/view/${match[1]}/`,
    inList: {
      name: 'currentJobId',
      address: (id) => `https://www.linkedin.com/jobs/view/${id}/`,
    },
    hasPanel: true,
  },
  {
    key: 'indeed',
    name: 'Indeed',
    domains: ['indeed.com', 'indeed.co.in'],
    job: /^\/(?:viewjob|rc\/clk|pagead\/clk|m\/viewjob)/,
    keep: ['jk'],
    inList: { name: 'vjk', address: (id) => `https://in.indeed.com/viewjob?jk=${id}` },
    hasPanel: true,
  },
  {
    key: 'foundit',
    name: 'Foundit',
    domains: ['foundit.in'],
    job: /^\/job\/[a-z0-9-]+-\d{5,}\/?$/i,
    isNamedInLink: true,
  },
  {
    key: 'instahyre',
    name: 'Instahyre',
    domains: ['instahyre.com'],
    job: /^\/job-\d+-[a-z0-9-]+\/?$/i,
    hasPanel: true,
  },
  {
    key: 'cutshort',
    name: 'Cutshort',
    domains: ['cutshort.io'],
    job: /^\/job\/[A-Za-z0-9-]+\/?$/,
  },
  {
    key: 'hirist',
    name: 'Hirist',
    domains: ['hirist.tech', 'hirist.com'],
    job: /^\/j\/[a-z0-9-]+-\d{4,}(?:\.html)?\/?$/i,
    isNamedInLink: true,
    hasPanel: true,
  },
  {
    key: 'iimjobs',
    name: 'IIMJobs',
    domains: ['iimjobs.com'],
    job: /^\/j\/[a-z0-9-]+-\d{4,}(?:\.html)?\/?$/i,
    isNamedInLink: true,
    hasPanel: true,
  },
  {
    key: 'apna',
    name: 'Apna',
    domains: ['apna.co'],
    job: /^\/job\/.+/,
  },
  {
    key: 'internshala',
    name: 'Internshala',
    domains: ['internshala.com'],
    job: /^\/(?:job|internship)\/detail\/.+/,
  },
  {
    key: 'wellfound',
    name: 'Wellfound',
    domains: ['wellfound.com'],
    job: /^\/jobs\/\d+/,
  },
  {
    key: 'glassdoor',
    name: 'Glassdoor',
    domains: ['glassdoor.co.in', 'glassdoor.com'],
    job: /^\/(?:job-listing|partner\/jobListing)/,
    keep: ['jl'],
  },
  {
    key: 'shine',
    name: 'Shine',
    domains: ['shine.com'],
    job: /^\/jobs\/.+\/\d+\/?$/,
  },
  {
    key: 'timesjobs',
    name: 'TimesJobs',
    domains: ['timesjobs.com'],
    job: /^\/job-detail\/.+/,
  },
  {
    key: 'workindia',
    name: 'WorkIndia',
    domains: ['workindia.in'],
    job: /^\/jobs?\/.*\d{4,}/,
  },
];

/** A job's page on a site we do not know: it says so in its path, and is more than a list. */
const ANY_JOB = /\/(?:jobs?|careers?|openings?|vacanc(?:y|ies)|positions?)\/[^/]+/i;

const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** A site by its key: one of those above, or the domain of any other. */
export function siteOf(key: string): JobSiteKind | null {
  const known = SITES.find((site) => site.key === key);
  if (known) return known;
  return DOMAIN.test(key) && key.length <= 60
    ? { key, name: key, domains: [key], job: ANY_JOB }
    : null;
}

export const isOnDomain = (host: string, domain: string): boolean =>
  host === domain || host.endsWith(`.${domain}`);
export const isOnSite = (host: string, site: JobSiteKind): boolean =>
  site.domains.some((domain) => isOnDomain(host.toLowerCase(), domain));

/** The site a link or an email address is on, among those named above. */
export function knownSiteAt(host: string): JobSiteKind | null {
  return SITES.find((site) => isOnSite(host, site)) ?? null;
}

export function siteByName(name: string): JobSiteKind | null {
  const said = name.trim().toLowerCase();
  return SITES.find((site) => site.name.toLowerCase() === said) ?? siteOf(said);
}

/** Where a person goes to look for a job by hand when no link came with it. */
export const frontPageOf = (site: JobSiteKind): string => `https://www.${site.domains[0]}/`;
