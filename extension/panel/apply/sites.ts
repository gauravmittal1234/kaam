import { READS_LINKEDIN } from '../switches';
import type { RunnerSite } from './contract';

/** Where the runner may work. */
export interface ApplySite {
  key: RunnerSite;
  /** What Chrome is asked to allow, for this site alone. One of the manifest's optional hosts. */
  origin: string;
  /** Exactly these hosts carry its forms. */
  hosts: readonly string[];
  /** The resume is attached to the form. Naukri sends the one in the person's profile there. */
  takesFile: boolean;
  /** They are signed in there as themselves. The first one there is sent by their own hand. */
  needsAccount: boolean;
  /** Every one is: the site does not take the last press from a script, and we leave it at that. */
  isSentByHand?: true;
  /** At most this many in a day, counted here. */
  perDay: number;
}

export const APPLY_SITES: Record<RunnerSite, ApplySite> = {
  greenhouse: {
    key: 'greenhouse',
    origin: 'https://*.greenhouse.io/*',
    hosts: [
      'boards.greenhouse.io',
      'job-boards.greenhouse.io',
      'boards.eu.greenhouse.io',
      'job-boards.eu.greenhouse.io',
    ],
    takesFile: true,
    needsAccount: false,
    perDay: 30,
  },
  lever: {
    key: 'lever',
    origin: 'https://*.lever.co/*',
    hosts: ['jobs.lever.co', 'jobs.eu.lever.co'],
    takesFile: true,
    needsAccount: false,
    perDay: 30,
  },
  ashby: {
    key: 'ashby',
    origin: 'https://*.ashbyhq.com/*',
    hosts: ['jobs.ashbyhq.com'],
    takesFile: true,
    needsAccount: false,
    perDay: 30,
  },
  naukri: {
    key: 'naukri',
    origin: 'https://*.naukri.com/*',
    hosts: ['naukri.com', 'www.naukri.com'],
    takesFile: false,
    needsAccount: true,
    perDay: 25,
  },
  linkedin: {
    key: 'linkedin',
    origin: 'https://*.linkedin.com/*',
    hosts: ['www.linkedin.com', 'in.linkedin.com', 'linkedin.com'],
    takesFile: true,
    needsAccount: true,
    perDay: 10,
  },
  indeed: {
    key: 'indeed',
    origin: 'https://*.indeed.com/*',
    // The job, its form, and where one signs in.
    hosts: [
      ...['in.indeed.com', 'www.indeed.com', 'indeed.com'],
      ...['smartapply.indeed.com', 'secure.indeed.com'],
    ],
    takesFile: true,
    needsAccount: true,
    isSentByHand: true,
    perDay: 10,
  },
};
export const SITE_KEYS = Object.keys(APPLY_SITES) as RunnerSite[];

/** One switch in the panel. Nobody has to know which system stands behind a company's page. */
export const PLACE_KEYS = ['company', 'naukri', 'linkedin', 'indeed'] as const;
export type PlaceKey = (typeof PLACE_KEYS)[number];
/** The switches to show. A build that may not open LinkedIn has none for it. */
export const PLACES_HERE: readonly PlaceKey[] = PLACE_KEYS.filter(
  (key) => key !== 'linkedin' || READS_LINKEDIN,
);
export interface Place {
  key: PlaceKey;
  name: string;
  /** Small, under the name. */
  note?: string;
  /** What a job of it says. */
  row: string;
  /** In the middle of a sentence: "Opening ...". */
  spoken: string;
  sites: readonly RunnerSite[];
  /** Its rules forbid this in plain words. Said first, and they choose to use it anyway. */
  isForbidden?: true;
  /** Said before the switch goes on: what the site's rules say, and what could happen. */
  rules: readonly string[];
}
const forbidden = (name: string) =>
  `${name}’s rules do not allow tools that apply for you. It can restrict or close your account.`;
const FIRST =
  'You sign in there yourself. The first time, Rolish fills in the form and you press send.';

const STOPS = 'If the page asks for a check or a code, Rolish stops and you take over.';
export const PLACES: Record<PlaceKey, Place> = {
  company: {
    key: 'company',
    name: 'Company career pages',
    note: 'Greenhouse, Lever, Ashby',
    row: 'Company page',
    spoken: 'the company page',
    sites: ['greenhouse', 'lever', 'ashby'],
    rules: [
      'Companies’ own job pages. No account of yours is used.',
      'We found no rule against help with the form. Some of these pages check for bots, and a company may set yours aside.',
      STOPS,
    ],
  },
  naukri: {
    key: 'naukri',
    name: 'Naukri',
    row: 'Naukri',
    spoken: 'Naukri',
    sites: ['naukri'],
    rules: [
      FIRST,
      'Naukri’s terms forbid collecting its data by machine. We found no rule about filling in forms, and could not read the terms in full.',
      'Naukri could limit or close your account. It sends the resume you keep on Naukri. At most 25 a day.',
      STOPS,
    ],
  },
  linkedin: {
    key: 'linkedin',
    name: 'LinkedIn',
    row: 'LinkedIn',
    spoken: 'LinkedIn',
    sites: ['linkedin'],
    isForbidden: true,
    rules: [forbidden('LinkedIn'), `${FIRST} At most 10 a day.`, STOPS],
  },
  indeed: {
    key: 'indeed',
    name: 'Indeed',
    row: 'Indeed',
    spoken: 'Indeed',
    sites: ['indeed'],
    isForbidden: true,
    rules: [
      forbidden('Indeed'),
      'You sign in there yourself. Rolish fills in the form, and you press send each time. At most 10 a day.',
      STOPS,
    ],
  },
};
export const placeOf = (site: RunnerSite): Place =>
  Object.values(PLACES).find(({ sites }) => sites.includes(site)) ?? PLACES.company;
/** What Chrome is asked for in one question when a switch goes on. */
export const originsOf = (place: PlaceKey): string[] =>
  PLACES[place].sites.map((site) => APPLY_SITES[site].origin);

/** The address opens a form of this site, and nothing else. */
export function isOnSite(site: RunnerSite, address: string): boolean {
  try {
    const url = new URL(address);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      APPLY_SITES[site].hosts.includes(url.hostname)
    );
  } catch {
    return false;
  }
}
