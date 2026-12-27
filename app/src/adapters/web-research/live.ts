import { lookup } from 'node:dns/promises';
import { decodeEntities, dropNonText, htmlToText } from '@/adapters/job-feed/html-to-text';
import {
  WebResearchError,
  type SiteIcon,
  type SiteIcons,
  type SiteImage,
  type WebPage,
  type WebPageRequest,
  type WebResearchPort,
} from '@/ports/web-research';
import {
  checkUrl,
  normaliseAllowedDomain,
  resolvePublicAddress,
  type HostResolver,
  type ResolvedAddress,
} from './net';
import { isPathAllowed, parseRobots, type RobotsRule } from './robots';
import { httpsTransport, type Transport, type TransportResponse } from './transport';

/** Says what is calling and why. Carries no person's name, address or machine name. */
export const RESEARCH_USER_AGENT =
  "RolishResearch/0.1 (reads a company's public pages for a job application; job-search product)";
/** The name robots.txt groups are matched against. */
export const RESEARCH_AGENT_TOKEN = 'RolishResearch';

export const RESEARCH_TIMEOUT_MS = 10_000;
export const RESEARCH_MAX_BYTES = 1024 * 1024;
export const RESEARCH_MAX_REDIRECTS = 3;
export const RESEARCH_MAX_TEXT_CHARS = 20_000;
export const RESEARCH_MAX_TITLE_CHARS = 300;
export const RESEARCH_MAX_LINKS = 200;
export const RESEARCH_MAX_EMAILS = 20;
export const RESEARCH_MAX_ICONS = 30;
export const RESEARCH_MAX_IMAGE_BYTES = 512 * 1024;

/** How long a site's robots.txt answer is reused, and how long a failed read of it is. */
const ROBOTS_TTL_MS = 6 * 60 * 60 * 1000;
const ROBOTS_FAILED_TTL_MS = 15 * 60 * 1000;
const ROBOTS_MAX_HOSTS = 500;

export interface LiveWebResearchOptions {
  /** Tests inject these; the defaults are the system resolver and node:https. */
  resolver?: HostResolver;
  transport?: Transport;
  timeoutMs?: number;
  maxBytes?: number;
  now?: () => number;
}

const systemResolver: HostResolver = async (host) => {
  const found = await lookup(host, { all: true, verbatim: true });
  return found.map(({ address, family }) => ({ address, family: family === 6 ? 6 : 4 }));
};

/** What a host's robots.txt says: rules to check, or "stay out" when it could not be read. */
type RobotsAnswer =
  | { blocked: true; kind: 'blocked_by_robots' | 'not_allowed' | 'unreachable' | 'timeout' }
  | { blocked: false; rules: RobotsRule[] };

const STAY_OUT: RobotsAnswer = { blocked: true, kind: 'blocked_by_robots' };

const BLOCKED_MESSAGES = {
  blocked_by_robots: "The site's robots.txt could not be read, so the site is left alone.",
  not_allowed: 'The site resolves to an address that is not public.',
  unreachable: 'The site could not be reached.',
  timeout: 'The site did not answer in time.',
} as const;

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

// ---------------------------------------------------------------------------
// Turning a page into text, links and addresses
// ---------------------------------------------------------------------------

/** The address of one anchor tag, given the whole tag. */
const HREF = /^<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const EMAIL =
  /[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}/gi;
/** "logo@2x.png" is a file name, not an address. */
const FILE_ENDINGS = /\.(?:png|jpe?g|gif|svg|webp|avif|ico|css|js)$/;

function titleOf(html: string): string | null {
  // Looked for once each, from where the one before was found: never from every "<title".
  const open = /<title\b[^>]*>/i.exec(html.slice(0, html.lastIndexOf('>') + 1));
  if (!open) return null;
  const from = open.index + open[0].length;
  const close = /<\/title\s*>/gi;
  close.lastIndex = from;
  const end = close.exec(html);
  if (!end) return null;
  const title = htmlToText(html.slice(from, end.index), { maxChars: 2000 })
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, RESEARCH_MAX_TITLE_CHARS)
    .trim();
  return title === '' ? null : title;
}

function hrefsOf(html: string): string[] {
  const hrefs: string[] = [];
  const content = dropNonText(html);
  // Only whole tags are read: up to the last ">" every tag that opens also closes, so
  // each is read once however the page is built.
  const tags = content.slice(0, content.lastIndexOf('>') + 1).matchAll(/<a\b[^>]*>/gi);
  for (const tag of tags) {
    const match = HREF.exec(tag[0]);
    if (!match) continue;
    const raw = match[1] ?? match[2] ?? match[3] ?? '';
    const href = decodeEntities(raw).trim();
    if (href !== '') hrefs.push(href);
    if (hrefs.length >= 5000) break;
  }
  return hrefs;
}

function addEmails(found: Set<string>, text: string): void {
  for (const match of text.matchAll(EMAIL)) {
    if (found.size >= RESEARCH_MAX_EMAILS) return;
    const email = match[0].toLowerCase();
    if (email.length <= 255 && !FILE_ENDINGS.test(email)) found.add(email);
  }
}

function mailtoAddresses(href: string): string {
  const body = href.slice('mailto:'.length).split('?')[0] ?? '';
  try {
    return decodeURIComponent(body);
  } catch {
    return body;
  }
}

/** Plain text, as HTML that `htmlToText` will give back line for line. */
function plainAsHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\r\n|\r|\n/g, '<br>');
}

export function readPage(
  body: string,
  options: { url: URL; allowedDomain: string; isHtml: boolean },
): WebPage {
  const { url, allowedDomain, isHtml } = options;
  const text = htmlToText(isHtml ? body : plainAsHtml(body), {
    maxChars: RESEARCH_MAX_TEXT_CHARS,
  });
  const links = new Set<string>();
  const emails = new Set<string>();
  if (isHtml) {
    for (const href of hrefsOf(body)) {
      if (/^mailto:/i.test(href)) {
        addEmails(emails, mailtoAddresses(href));
        continue;
      }
      if (links.size >= RESEARCH_MAX_LINKS) continue;
      try {
        const target = checkUrl(new URL(href, url), allowedDomain);
        target.hash = '';
        links.add(target.href);
      } catch {
        // Off the company's site, not https, or not an address at all: left out.
      }
    }
  }
  addEmails(emails, text);
  const page = new URL(url);
  page.hash = '';
  return {
    url: page.href,
    title: isHtml ? titleOf(body) : null,
    text,
    links: [...links],
    emails: [...emails],
  };
}

/** One attribute of a tag, given the whole tag. */
function attributeOf(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(
    tag,
  );
  if (!match) return null;
  return decodeEntities(match[1] ?? match[2] ?? match[3] ?? '').trim() || null;
}

/** The icons a page names, in its order. One that is not on the company's own site is left out. */
export function readIcons(html: string, options: { url: URL; allowedDomain: string }): SiteIcon[] {
  const icons: SiteIcon[] = [];
  // Whole tags only, as in hrefsOf, and none of a length no real one has.
  const tags = html.slice(0, html.lastIndexOf('>') + 1).matchAll(/<link\b[^>]*>/gi);
  for (const [tag] of tags) {
    if (icons.length >= RESEARCH_MAX_ICONS) break;
    if (tag.length > 2000) continue;
    const rel = attributeOf(tag, 'rel')?.toLowerCase().split(/\s+/) ?? [];
    const isApple = rel.some((word) => /^apple-touch-icon(-precomposed)?$/.test(word));
    const href = attributeOf(tag, 'href');
    if (!href || !(isApple || rel.includes('icon'))) continue;
    try {
      const target = checkUrl(new URL(href, options.url), options.allowedDomain);
      target.hash = '';
      icons.push({
        url: target.href,
        isApple,
        type: attributeOf(tag, 'type')?.toLowerCase() ?? null,
        sizes: attributeOf(tag, 'sizes')?.toLowerCase() ?? null,
      });
    } catch {
      // Off the company's site, not https, or not an address at all: left out.
    }
  }
  return icons;
}

const PAGE = { accept: 'text/html, text/plain;q=0.9', binary: false };
const IMAGE = { accept: 'image/png, image/webp, image/*;q=0.5', binary: true };

/** The media type of a good answer. Throws for any other answer. */
function typeOf({ status, headers }: TransportResponse): string {
  if (status === 404 || status === 410) {
    throw new WebResearchError('not_found', 'The page was not found.');
  }
  if (status < 200 || status > 299) {
    throw new WebResearchError('rejected', `The site answered ${status}.`);
  }
  return (headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

// ---------------------------------------------------------------------------
// The adapter
// ---------------------------------------------------------------------------

/**
 * Reads one public page of a company's own site. It will not leave that site, will not
 * contact a private address, follows at most three same-site redirects, obeys robots.txt,
 * and gives up after ten seconds or one megabyte. It never retries.
 */
export class LiveWebResearch implements WebResearchPort {
  private readonly resolver: HostResolver;
  private readonly transport: Transport;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;
  private readonly now: () => number;
  private readonly robots = new Map<string, { until: number; answer: Promise<RobotsAnswer> }>();

  constructor(options: LiveWebResearchOptions = {}) {
    this.resolver = options.resolver ?? systemResolver;
    this.transport = options.transport ?? httpsTransport;
    this.timeoutMs = options.timeoutMs ?? RESEARCH_TIMEOUT_MS;
    this.maxBytes = options.maxBytes ?? RESEARCH_MAX_BYTES;
    this.now = options.now ?? Date.now;
  }

  async fetchPage(request: WebPageRequest): Promise<WebPage> {
    const { url, allowedDomain, response } = await this.open(request, PAGE);
    const type = typeOf(response);
    if (type !== 'text/html' && type !== 'text/plain') {
      throw new WebResearchError('not_text', 'The page is not text.');
    }
    return readPage(response.body, { url, allowedDomain, isHtml: type === 'text/html' });
  }

  async fetchIcons(request: WebPageRequest): Promise<SiteIcons> {
    const { url, allowedDomain, response } = await this.open(request, PAGE);
    if (typeOf(response) !== 'text/html') {
      throw new WebResearchError('not_text', 'The page is not text.');
    }
    return { url: url.href, icons: readIcons(response.body, { url, allowedDomain }) };
  }

  async fetchImage(request: WebPageRequest): Promise<SiteImage> {
    const { response } = await this.open(request, IMAGE);
    const type = typeOf(response);
    if (!type.startsWith('image/') || type.includes('svg') || !response.bytes) {
      throw new WebResearchError('not_image', 'That is not a picture that is read.');
    }
    return { bytes: response.bytes };
  }

  private async open(request: WebPageRequest, want: typeof PAGE) {
    const allowedDomain = normaliseAllowedDomain(request.allowedDomain);
    const start = checkUrl(request.url, allowedDomain);
    const found = await this.follow(start, allowedDomain, request.signal, true, want);
    return { ...found, allowedDomain };
  }

  /**
   * GET `start`, following same-site redirects by hand. Every address on the way passes
   * the allow-list, the robots.txt check (when `obeyRobots`) and the public-address check.
   */
  private async follow(
    start: URL,
    allowedDomain: string,
    signal: AbortSignal | undefined,
    obeyRobots: boolean,
    want = PAGE,
  ): Promise<{ url: URL; response: TransportResponse }> {
    let url = start;
    for (let redirects = 0; ; redirects += 1) {
      if (obeyRobots) await this.checkRobots(url, allowedDomain, signal);
      const response = await this.get(url, signal, want);
      const location = response.headers.location;
      if (!REDIRECTS.has(response.status) || location === undefined) return { url, response };
      if (redirects >= RESEARCH_MAX_REDIRECTS) {
        throw new WebResearchError('rejected', 'The site redirected too many times.');
      }
      let next: URL;
      try {
        next = new URL(location, url);
      } catch {
        throw new WebResearchError('rejected', 'The site redirected to an unusable address.');
      }
      url = checkUrl(next, allowedDomain);
    }
  }

  private async get(
    url: URL,
    signal: AbortSignal | undefined,
    want: typeof PAGE,
  ): Promise<TransportResponse> {
    const address = await this.resolve(url.hostname, signal);
    const target = new URL(url);
    target.hash = '';
    return this.transport(target.href, {
      address: address.address,
      family: address.family,
      headers: {
        'User-Agent': RESEARCH_USER_AGENT,
        Accept: want.accept,
        'Accept-Encoding': 'identity',
      },
      maxBytes: want.binary ? Math.min(this.maxBytes, RESEARCH_MAX_IMAGE_BYTES) : this.maxBytes,
      ...(want.binary ? { binary: true } : {}),
      timeoutMs: this.timeoutMs,
      ...(signal ? { signal } : {}),
    });
  }

  /** The DNS lookup has the same deadline as the request that follows it. */
  private async resolve(host: string, signal: AbortSignal | undefined): Promise<ResolvedAddress> {
    if (signal?.aborted) throw new WebResearchError('timeout', 'Reading the page was stopped.');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new WebResearchError('timeout', 'Finding the site took too long.')),
        this.timeoutMs,
      );
    });
    try {
      return await Promise.race([resolvePublicAddress(host, this.resolver), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async checkRobots(
    url: URL,
    allowedDomain: string,
    signal: AbortSignal | undefined,
  ): Promise<void> {
    const answer = await this.robotsFor(url.hostname, allowedDomain, signal);
    if (answer.blocked) throw new WebResearchError(answer.kind, BLOCKED_MESSAGES[answer.kind]);
    if (!isPathAllowed(answer.rules, `${url.pathname}${url.search}`)) {
      throw new WebResearchError('blocked_by_robots', "The site's robots.txt disallows this page.");
    }
  }

  /** One robots.txt read per host, shared by every page of that host until it expires. */
  private robotsFor(
    host: string,
    allowedDomain: string,
    signal: AbortSignal | undefined,
  ): Promise<RobotsAnswer> {
    const now = this.now();
    const cached = this.robots.get(host);
    if (cached && cached.until > now) return cached.answer;
    if (this.robots.size >= ROBOTS_MAX_HOSTS) this.robots.clear();
    const entry = {
      until: now + ROBOTS_TTL_MS,
      answer: this.readRobots(host, allowedDomain, signal),
    };
    this.robots.set(host, entry);
    void entry.answer.then(
      (answer) => {
        if (answer.blocked) entry.until = now + ROBOTS_FAILED_TTL_MS;
      },
      // The caller gave up: that says nothing about the site, so nothing is remembered.
      () => {
        if (this.robots.get(host) === entry) this.robots.delete(host);
      },
    );
    return entry.answer;
  }

  /**
   * Read a host's robots.txt. If the file cannot be read the host is left alone: when the
   * host itself cannot be contacted the answer says why (so a dead site is reported as
   * dead, not as "blocked"), and anything else odd about the file means "stay out".
   * Rejects only when the caller stopped the read.
   */
  private async readRobots(
    host: string,
    allowedDomain: string,
    signal: AbortSignal | undefined,
  ): Promise<RobotsAnswer> {
    const stopped = () => new WebResearchError('timeout', 'Reading the page was stopped.');
    try {
      // The host's own address is judged first, so that verdict is not mistaken for a
      // problem with the file.
      await this.resolve(host, signal);
    } catch (error) {
      if (signal?.aborted) throw stopped();
      const kind = error instanceof WebResearchError ? error.kind : 'unreachable';
      return kind === 'not_allowed' || kind === 'timeout'
        ? { blocked: true, kind }
        : { blocked: true, kind: 'unreachable' };
    }
    let response: TransportResponse;
    try {
      const start = checkUrl(`https://${host}/robots.txt`, allowedDomain);
      ({ response } = await this.follow(start, allowedDomain, signal, false));
    } catch (error) {
      if (signal?.aborted) throw stopped();
      if (error instanceof WebResearchError) {
        if (error.kind === 'unreachable' || error.kind === 'timeout') {
          return { blocked: true, kind: error.kind };
        }
      }
      return STAY_OUT;
    }
    // No robots.txt: nothing is asked of us.
    if (response.status === 404 || response.status === 410) return { blocked: false, rules: [] };
    if (response.status < 200 || response.status > 299) return STAY_OUT;
    return { blocked: false, rules: parseRobots(response.body, RESEARCH_AGENT_TOKEN) };
  }
}
