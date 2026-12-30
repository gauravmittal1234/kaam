import { isPlainHttpsLink } from '@/lib/web-link';
import { isOnSite, knownSiteAt, type JobSiteKind } from '../sites';

/**
 * Links out of a job site's email. Everything is worked out from the address itself: nothing is
 * opened, not even to see where a tracking link leads. Safe in client components.
 */

/** Where a tracking link says it goes. */
const INNER = ['url', 'u', 'q', 'redirect', 'redirecturl', 'redirect_url', 'target', 'dest', 'to'];
const MOST_WRAPPINGS = 4;

function parse(link: string): URL | null {
  try {
    return new URL(link);
  } catch {
    return null;
  }
}

const innerOf = (url: URL): URL | null => {
  for (const [name, value] of url.searchParams) {
    if (!INNER.includes(name.toLowerCase()) || !/^https?:\/\//i.test(value)) continue;
    const inner = parse(value);
    if (inner) return inner;
  }
  return null;
};

/** The address inside a wrapped one, as far as the address itself says. */
export function unwrap(link: string): URL | null {
  let url = parse(link.trim());
  for (let step = 0; url && step < MOST_WRAPPINGS; step += 1) {
    const inner = innerOf(url);
    if (!inner) break;
    url = inner;
  }
  return url;
}

/** The site a link belongs to once unwrapped. */
export const siteAt = (link: string): JobSiteKind | null => {
  const url = unwrap(link);
  return url ? knownSiteAt(url.hostname) : null;
};

export interface SiteLink {
  url: string;
  /** The address itself says that it is one job. Otherwise only the words beside it can. */
  isJob: boolean;
}

/**
 * A link on this site and nowhere else, over https, without what follows a person around. Null for
 * any other: another domain, a look-alike, a name before the host, or a page that is no job.
 */
export function linkOnSite(link: string, site: JobSiteKind): SiteLink | null {
  const url = unwrap(link);
  if (!url || !['http:', 'https:'].includes(url.protocol)) return null;
  url.protocol = 'https:';
  if (url.port || url.username || url.password || !isOnSite(url.hostname, site)) return null;
  const match = site.job.exec(url.pathname);
  if (match) {
    if (site.one) return { url: site.one(match), isJob: true };
    const kept = new URL(`https://${url.hostname}${url.pathname}`);
    for (const name of site.keep ?? []) {
      const value = url.searchParams.get(name);
      if (value && /^[\w-]{1,80}$/.test(value)) kept.searchParams.set(name, value);
    }
    // An address that only its own number tells apart is no job without it.
    if (site.keep && kept.search === '') return null;
    return isPlainHttpsLink(kept.href) ? { url: kept.href, isJob: true } : null;
  }
  // A list with one job open beside it.
  const open = site.inList && url.searchParams.get(site.inList.name);
  if (site.inList && open && /^[\w-]{6,40}$/.test(open)) {
    return { url: site.inList.address(open), isJob: true };
  }
  // A closed tracking link on the site's own mail address, such as "cts.indeed.com/v3/…".
  const isMailHost = !/^(?:www\.|m\.|in\.)?[a-z0-9-]+\.[a-z.]+$/i.test(url.hostname);
  if (!isMailHost || url.href.length > 1000 || !isPlainHttpsLink(url.href)) return null;
  return { url: url.href, isJob: false };
}
