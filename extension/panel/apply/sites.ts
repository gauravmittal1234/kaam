import type { RunnerSite } from './contract';

/** Where the runner may work, and what a person reads before a site is switched on. */
export interface ApplySite {
  key: RunnerSite;
  name: string;
  /** What Chrome is asked to allow, for this site alone. One of the manifest's optional hosts. */
  origin: string;
  /** Exactly these hosts carry its forms. */
  hosts: readonly string[];
  /** The resume is attached to the form. Naukri sends the one in the person's profile there. */
  takesFile: boolean;
  /** Said before the switch goes on: what the site's rules say, and what could happen. */
  rules: readonly string[];
}

const STOPS = 'If the page asks for a check or a code, Rolish stops and you take over.';

export const APPLY_SITES: Record<RunnerSite, ApplySite> = {
  greenhouse: {
    key: 'greenhouse',
    name: 'Greenhouse',
    origin: 'https://*.greenhouse.io/*',
    hosts: [
      'boards.greenhouse.io',
      'job-boards.greenhouse.io',
      'boards.eu.greenhouse.io',
      'job-boards.eu.greenhouse.io',
    ],
    takesFile: true,
    rules: [
      'Companies’ own job pages. No account of yours is used.',
      'We found no rule against help with the form. A company may still set aside an application that looks automatic.',
      STOPS,
    ],
  },
  lever: {
    key: 'lever',
    name: 'Lever',
    origin: 'https://*.lever.co/*',
    hosts: ['jobs.lever.co', 'jobs.eu.lever.co'],
    takesFile: true,
    rules: [
      'Companies’ own job pages. No account of yours is used.',
      'We found no rule against help with the form. A company may still set aside an application that looks automatic.',
      STOPS,
    ],
  },
  ashby: {
    key: 'ashby',
    name: 'Ashby',
    origin: 'https://*.ashbyhq.com/*',
    hosts: ['jobs.ashbyhq.com'],
    takesFile: true,
    rules: [
      'Companies’ own job pages. No account of yours is used.',
      'Ashby checks applications for bots, and a company may set yours aside.',
      STOPS,
    ],
  },
  naukri: {
    key: 'naukri',
    name: 'Naukri',
    origin: 'https://*.naukri.com/*',
    hosts: ['naukri.com', 'www.naukri.com'],
    takesFile: false,
    rules: [
      'You sign in to Naukri yourself. Rolish never sees your password.',
      'Naukri’s terms forbid collecting its data by machine. We found no rule about filling in forms, and could not read the terms in full.',
      'Naukri could limit or close your account. It sends the resume you keep on Naukri.',
      STOPS,
    ],
  },
};
export const SITE_KEYS = Object.keys(APPLY_SITES) as RunnerSite[];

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
