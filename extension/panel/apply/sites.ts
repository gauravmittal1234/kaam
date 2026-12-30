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
  },
  lever: {
    key: 'lever',
    origin: 'https://*.lever.co/*',
    hosts: ['jobs.lever.co', 'jobs.eu.lever.co'],
    takesFile: true,
  },
  ashby: {
    key: 'ashby',
    origin: 'https://*.ashbyhq.com/*',
    hosts: ['jobs.ashbyhq.com'],
    takesFile: true,
  },
  naukri: {
    key: 'naukri',
    origin: 'https://*.naukri.com/*',
    hosts: ['naukri.com', 'www.naukri.com'],
    takesFile: false,
  },
};
export const SITE_KEYS = Object.keys(APPLY_SITES) as RunnerSite[];

/** One switch in the panel. Nobody has to know which system stands behind a company's page. */
export const PLACE_KEYS = ['company', 'naukri'] as const;
export type PlaceKey = (typeof PLACE_KEYS)[number];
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
  /** Said before the switch goes on: what the site's rules say, and what could happen. */
  rules: readonly string[];
}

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
      'You sign in to Naukri yourself. Rolish never sees your password.',
      'Naukri’s terms forbid collecting its data by machine. We found no rule about filling in forms, and could not read the terms in full.',
      'Naukri could limit or close your account. It sends the resume you keep on Naukri.',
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
