import type { ResearchPageKind } from './schema';

/**
 * Choosing which of a home page's links are worth reading: at most one "about" page, one
 * careers page and one blog index. Links are text from outside; they are only compared
 * against the fixed words below and never followed unless they stay on the company's site.
 */

export type PickedKind = Exclude<ResearchPageKind, 'home'>;

export interface PickedPage {
  url: string;
  kind: PickedKind;
}

/** In the order pages are worth a place in the budget. */
const KIND_WORDS: [PickedKind, ReadonlySet<string>][] = [
  [
    'about',
    new Set([
      'about',
      'about-us',
      'aboutus',
      'company',
      'team',
      'our-team',
      'our-story',
      'who-we-are',
      'mission',
    ]),
  ],
  [
    'careers',
    new Set([
      'careers',
      'career',
      'jobs',
      'join',
      'join-us',
      'joinus',
      'work-with-us',
      'hiring',
      'open-roles',
    ]),
  ],
  ['blog', new Set(['blog', 'news', 'engineering', 'newsroom', 'stories'])],
];

/** A page deeper than this is an article or a listing entry, not the section's front page. */
const MAX_DEPTH = 3;

function kindOfWord(word: string): PickedKind | null {
  for (const [kind, words] of KIND_WORDS) if (words.has(word)) return kind;
  return null;
}

function isAllowedHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** What kind of page an address looks like, from its last path word or its subdomain. */
function kindOf(url: URL, domain: string): PickedKind | null {
  const segments = url.pathname
    .toLowerCase()
    .split('/')
    .filter((segment) => segment !== '');
  if (segments.length === 0) {
    // "careers.lantern.example/": the subdomain names the section.
    const host = url.hostname;
    if (host === domain || host === `www.${domain}`) return null;
    return kindOfWord(host.slice(0, host.indexOf('.')));
  }
  if (segments.length > MAX_DEPTH) return null;
  const last = (segments[segments.length - 1] as string).replace(/\.(?:html?|php|aspx?)$/, '');
  return kindOfWord(last);
}

/**
 * Pick at most `limit` pages from `links`, one per kind, in the order about, careers,
 * blog. Within a kind the shortest path wins. Only https pages on the company's own site
 * are considered, and never one of the `exclude` addresses (the home page itself).
 */
export function pickPages(
  links: readonly string[],
  options: { allowedDomain: string; exclude?: readonly string[]; limit: number },
): PickedPage[] {
  const domain = options.allowedDomain.trim().toLowerCase();
  const withoutFragment = (url: URL): string => {
    const copy = new URL(url);
    copy.hash = '';
    return copy.href;
  };
  const excluded = new Set<string>();
  for (const raw of options.exclude ?? []) {
    try {
      excluded.add(withoutFragment(new URL(raw)));
    } catch {
      // Not an address: nothing to exclude.
    }
  }

  const best = new Map<PickedKind, URL>();
  for (const raw of links) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (
      url.protocol !== 'https:' ||
      url.port !== '' ||
      url.username !== '' ||
      url.password !== ''
    ) {
      continue;
    }
    if (!isAllowedHost(url.hostname, domain)) continue;
    // A query string marks a search, a filter or a tracking link, not a section's front page.
    if (url.search !== '') continue;
    url.hash = '';
    if (url.href.length > 500 || excluded.has(url.href)) continue;
    const kind = kindOf(url, domain);
    if (!kind) continue;
    const current = best.get(kind);
    if (
      !current ||
      url.pathname.length < current.pathname.length ||
      (url.pathname.length === current.pathname.length && url.href < current.href)
    ) {
      best.set(kind, url);
    }
  }

  const picked: PickedPage[] = [];
  for (const [kind] of KIND_WORDS) {
    const url = best.get(kind);
    if (url && picked.length < options.limit) picked.push({ url: url.href, kind });
  }
  return picked;
}
