/**
 * Company research: the text of a company's own public web pages, read once and reused
 * for every candidate's pitch. Other modules import from here only.
 *
 * Everything a page holds is text from outside. It is stored as plain text, must be shown
 * escaped, and may be given to the AI only inside a delimited data section.
 */
import { errors } from '@/lib/errors';
import { getCompany } from '@/modules/companies';
import { WebResearchError, type WebPage } from '@/ports/web-research';
import { getPorts } from '@/ports/registry';
import { pickPages } from './links';
import {
  inResearchTransaction,
  loadPages,
  loadRun,
  lockCompanyResearch,
  saveResearch,
  type PageToStore,
  type StoredPage,
  type StoredRun,
} from './queries';
import type { ResearchPageKind, ResearchStatus } from './schema';

export { getKnownFacts, type KnownFact } from './known-facts';

/** A read newer than this is reused. */
export const RESEARCH_MAX_AGE_DAYS = 14;
/**
 * A read that could not reach the site is tried again after this long: a DNS blip must
 * not leave every candidate's pitch for that company without research for two weeks.
 */
export const RESEARCH_RETRY_FAILED_HOURS = 6;
/** Pages per company per read, home page included. */
export const RESEARCH_PAGE_BUDGET = 4;
/** The wait between two pages of the same site. */
export const RESEARCH_PAUSE_MS = 500;
/** One read of one company stops asking for pages after this long. */
export const RESEARCH_TIME_BUDGET_MS = 60_000;

const MAX_TEXT_CHARS = 20_000;
const MAX_TITLE_CHARS = 300;
const MAX_URL_CHARS = 500;
const MAX_EMAILS = 20;
const MAX_EMAIL_CHARS = 255;

export interface ResearchPage {
  id: number;
  url: string;
  kind: 'home' | 'about' | 'blog' | 'careers';
  title: string | null;
  text: string;
  emails: string[];
  fetchedAt: Date;
}

export interface CompanyResearch {
  companyId: number;
  status: 'ok' | 'empty' | 'no_website' | 'failed';
  fetchedAt: Date;
  pages: ResearchPage[];
}

export interface ResearchOptions {
  now?: Date;
  signal?: AbortSignal;
  /** Read the site again even if a recent read is stored. */
  force?: boolean;
  /** The pause between pages. Tests pass one that does not wait. */
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const KIND_ORDER: ResearchPageKind[] = ['home', 'about', 'careers', 'blog'];

function assemble(run: StoredRun, pages: StoredPage[]): CompanyResearch {
  return {
    companyId: run.companyId,
    status: run.status,
    fetchedAt: run.fetchedAt,
    pages: [...pages].sort(
      (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.id - b.id,
    ),
  };
}

/** A page from outside, cut to what the table holds. Null if there is nothing to keep. */
function storable(page: WebPage, kind: ResearchPageKind): PageToStore | null {
  const text = page.text.slice(0, MAX_TEXT_CHARS).trim();
  if (text === '' || page.url.length > MAX_URL_CHARS || !page.url.startsWith('https://')) {
    return null;
  }
  const title = page.title?.slice(0, MAX_TITLE_CHARS).trim() ?? '';
  const emails = [...new Set(page.emails.map((email) => email.trim().toLowerCase()))]
    .filter((email) => email !== '' && email.length <= MAX_EMAIL_CHARS)
    .slice(0, MAX_EMAILS);
  return { url: page.url, kind, title: title === '' ? null : title, text, emails };
}

/** Home-page failures that mean "the site could not be reached", not "nothing to read". */
const FAILED_KINDS = new Set(['unreachable', 'timeout', 'not_allowed']);

interface ReadResult {
  status: Exclude<ResearchStatus, 'no_website'>;
  error: string | null;
  pages: PageToStore[];
}

async function readSite(
  domain: string,
  options: { signal: AbortSignal; sleep: (ms: number) => Promise<void> },
): Promise<ReadResult> {
  const web = getPorts().webResearch;
  const homeUrl = `https://${domain}/`;
  let home: WebPage;
  try {
    home = await web.fetchPage({ url: homeUrl, allowedDomain: domain, signal: options.signal });
  } catch (error) {
    // Anything else (the reader switched off, a bug) is not a fact about the site.
    if (!(error instanceof WebResearchError)) throw error;
    return {
      status: FAILED_KINDS.has(error.kind) ? 'failed' : 'empty',
      error: `home: ${error.kind}`,
      pages: [],
    };
  }

  const pages: PageToStore[] = [];
  const seen = new Set<string>([home.url]);
  const homePage = storable(home, 'home');
  if (homePage) pages.push(homePage);

  const picked = pickPages(home.links, {
    allowedDomain: domain,
    exclude: [homeUrl, home.url],
    limit: RESEARCH_PAGE_BUDGET - 1,
  });
  const skipped: string[] = [];
  for (const { url, kind } of picked) {
    if (options.signal.aborted) break;
    await options.sleep(RESEARCH_PAUSE_MS);
    try {
      const page = await web.fetchPage({ url, allowedDomain: domain, signal: options.signal });
      // Two links that end at the same address are one page.
      if (seen.has(page.url)) continue;
      seen.add(page.url);
      const kept = storable(page, kind);
      if (kept) pages.push(kept);
    } catch (error) {
      if (!(error instanceof WebResearchError)) throw error;
      skipped.push(`${kind}: ${error.kind}`);
    }
  }

  if (pages.length > 0) {
    return { status: 'ok', error: skipped.length > 0 ? skipped.join(', ') : null, pages };
  }
  return { status: 'empty', error: ['home: no text', ...skipped].join(', '), pages };
}

/**
 * The company's public pages as plain text: the stored read if it is recent enough,
 * otherwise a new read of its site (home page plus at most one each of about, careers
 * and blog). One read per company at a time; the result is shared by every candidate.
 *
 * A database connection is held while the site is read, so call this from a background
 * job, not from a request.
 */
export async function researchCompany(
  companyId: number,
  options: ResearchOptions = {},
): Promise<CompanyResearch> {
  const company = await getCompany(companyId);
  if (!company) throw errors.notFound('That company does not exist.');
  const domain = company.websiteDomain?.trim().toLowerCase() || null;
  const sleep = options.sleep ?? realSleep;

  return inResearchTransaction(async (tx) => {
    await lockCompanyResearch(tx, companyId);
    const now = options.now ?? new Date();
    const stored = await loadRun(companyId, tx);

    if (!domain) {
      if (stored?.status !== 'no_website') {
        await saveResearch(tx, {
          companyId,
          status: 'no_website',
          fetchedAt: now,
          error: null,
          pages: [],
        });
      }
      return assemble(
        stored?.status === 'no_website'
          ? stored
          : { companyId, status: 'no_website', fetchedAt: now, pageCount: 0, error: null },
        [],
      );
    }

    const maxAgeMs =
      stored?.status === 'failed'
        ? RESEARCH_RETRY_FAILED_HOURS * 60 * 60 * 1000
        : RESEARCH_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
    const isFresh =
      stored !== null &&
      // A company that has since gained a website is read straight away.
      stored.status !== 'no_website' &&
      now.getTime() - stored.fetchedAt.getTime() < maxAgeMs;
    if (isFresh && !options.force) return assemble(stored, await loadPages(companyId, tx));

    const budget = AbortSignal.timeout(RESEARCH_TIME_BUDGET_MS);
    const signal = options.signal ? AbortSignal.any([options.signal, budget]) : budget;
    const result = await readSite(domain, { signal, sleep });
    // A read the caller stopped is not a finding about the site: nothing is stored.
    options.signal?.throwIfAborted();

    // "Could not be reached" says nothing about what the site holds: the pages of the
    // last read that worked are kept, and the run says this one failed.
    await saveResearch(tx, {
      companyId,
      fetchedAt: now,
      ...result,
      keepEarlierPages: result.status === 'failed',
    });
    const pages = await loadPages(companyId, tx);
    return assemble(
      {
        companyId,
        status: result.status,
        fetchedAt: now,
        pageCount: pages.length,
        error: result.error,
      },
      pages,
    );
  });
}

/** The stored read of a company's site, or null if it has never been read. No network. */
export async function getCompanyResearch(companyId: number): Promise<CompanyResearch | null> {
  const run = await loadRun(companyId);
  if (!run) return null;
  return assemble(run, await loadPages(companyId));
}
