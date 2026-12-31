import { APPLIES_ON, READS_LINKEDIN } from '../switches';
import type { RunnerSite } from './contract';

/** Where the runner may work. */
export interface ApplySite {
  key: RunnerSite;
  /** What Chrome is asked to allow, for this site alone. Each is one of the manifest's optional hosts. */
  origins: readonly string[];
  /** Exactly these hosts carry its forms. */
  hosts: readonly string[];
  /** The resume is attached to the form. Naukri sends the one in the person's profile there. */
  takesFile: boolean;
  /** They are signed in there as themselves. The first one there is sent by their own hand. */
  needsAccount: boolean;
  /** Every one is: the site does not take the last press from a script, and we leave it at that. */
  isSentByHand?: true;
  /** We do not know its form. The person applies, and Rolish puts in what it is sure of (`help.ts`). */
  isHelped?: true;
}

/**
 * The portals on which Rolish opens the job and helps, all in the same way. One that gets a recipe
 * of its own moves out of this table. The name, and the domains that Chrome is asked for: a form
 * may be on any part of them.
 */
const HELPED = {
  foundit: { name: 'Foundit', domains: ['foundit.in'] },
  shine: { name: 'Shine', domains: ['shine.com'] },
  timesjobs: { name: 'TimesJobs', domains: ['timesjobs.com'] },
  instahyre: { name: 'Instahyre', domains: ['instahyre.com'] },
  hirist: { name: 'Hirist', domains: ['hirist.tech', 'hirist.com'] },
  iimjobs: { name: 'IIMJobs', domains: ['iimjobs.com'] },
  cutshort: { name: 'Cutshort', domains: ['cutshort.io'] },
  apna: { name: 'Apna', domains: ['apna.co'] },
  internshala: { name: 'Internshala', domains: ['internshala.com'] },
  wellfound: { name: 'Wellfound', domains: ['wellfound.com'] },
  workindia: { name: 'WorkIndia', domains: ['workindia.in'] },
  glassdoor: { name: 'Glassdoor', domains: ['glassdoor.co.in', 'glassdoor.com'] },
} as const satisfies Partial<Record<RunnerSite, { name: string; domains: readonly string[] }>>;
type Helped = keyof typeof HELPED;
export const HELPED_KEYS = Object.keys(HELPED) as Helped[];
const helped = Object.fromEntries(
  HELPED_KEYS.map((key): [Helped, ApplySite] => [
    key,
    {
      key,
      origins: HELPED[key].domains.map((domain) => `https://*.${domain}/*`),
      hosts: HELPED[key].domains,
      ...{ takesFile: true, needsAccount: true, isHelped: true },
    },
  ]),
) as Record<Helped, ApplySite>;

export const APPLY_SITES: Record<RunnerSite, ApplySite> = {
  greenhouse: {
    key: 'greenhouse',
    origins: ['https://*.greenhouse.io/*'],
    hosts: [
      'boards.greenhouse.io',
      'job-boards.greenhouse.io',
      'boards.eu.greenhouse.io',
      'job-boards.eu.greenhouse.io',
    ],
    takesFile: true,
    needsAccount: false,
  },
  lever: {
    key: 'lever',
    origins: ['https://*.lever.co/*'],
    hosts: ['jobs.lever.co', 'jobs.eu.lever.co'],
    takesFile: true,
    needsAccount: false,
  },
  ashby: {
    key: 'ashby',
    origins: ['https://*.ashbyhq.com/*'],
    hosts: ['jobs.ashbyhq.com'],
    takesFile: true,
    needsAccount: false,
  },
  naukri: {
    key: 'naukri',
    origins: ['https://*.naukri.com/*'],
    hosts: ['naukri.com', 'www.naukri.com'],
    takesFile: false,
    needsAccount: true,
  },
  linkedin: {
    key: 'linkedin',
    origins: ['https://*.linkedin.com/*'],
    hosts: ['www.linkedin.com', 'in.linkedin.com', 'linkedin.com'],
    takesFile: true,
    needsAccount: true,
  },
  indeed: {
    key: 'indeed',
    origins: ['https://*.indeed.com/*'],
    // The job, its form, and where one signs in.
    hosts: [
      ...['in.indeed.com', 'www.indeed.com', 'indeed.com'],
      ...['smartapply.indeed.com', 'secure.indeed.com'],
    ],
    takesFile: true,
    needsAccount: true,
    isSentByHand: true,
  },
  ...helped,
};
export const SITE_KEYS = Object.keys(APPLY_SITES) as RunnerSite[];

/** One line in the panel. Nobody has to know which system stands behind a company's page. */
export type PlaceKey = 'company' | 'naukri' | 'linkedin' | 'indeed' | Helped;
export interface Place {
  key: PlaceKey;
  name: string;
  /** What a job of it says. */
  row: string;
  /** In the middle of a sentence: "Opening ...". */
  spoken: string;
  sites: readonly RunnerSite[];
}
const portal = (key: Exclude<PlaceKey, 'company'>, name: string): Place => ({
  ...{ key, name, row: name, spoken: name, sites: [key] },
});
export const PLACES: readonly Place[] = [
  {
    key: 'company',
    name: 'Company career pages',
    row: 'Company page',
    spoken: 'the company page',
    sites: ['greenhouse', 'lever', 'ashby'],
  },
  portal('naukri', 'Naukri'),
  portal('linkedin', 'LinkedIn'),
  portal('indeed', 'Indeed'),
  ...HELPED_KEYS.map((key) => portal(key, HELPED[key].name)),
];
/** A build that may not open LinkedIn has no line for it. The same for sites that are not ready. */
export const PLACES_HERE = PLACES.filter(
  ({ key }) => (key !== 'linkedin' || READS_LINKEDIN) && (APPLIES_ON?.includes(key) ?? true),
);
export const SITES_HERE: readonly RunnerSite[] = PLACES_HERE.flatMap(({ sites }) => sites);
export const placeOf = (site: RunnerSite): Place =>
  PLACES.find(({ sites }) => sites.includes(site)) as Place;
/** What Chrome is asked for in one question. */
export const originsOf = ({ sites }: Pick<Place, 'sites'>): string[] =>
  sites.flatMap((site) => [...APPLY_SITES[site].origins]);

/** The address opens a form of this site, and nothing else. */
export function isOnSite(site: RunnerSite, address: string): boolean {
  const { hosts, isHelped } = APPLY_SITES[site];
  try {
    const url = new URL(address);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      hosts.some((host) => url.hostname === host || (isHelped && url.hostname.endsWith(`.${host}`)))
    );
  } catch {
    return false;
  }
}
