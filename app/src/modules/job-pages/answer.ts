import { createHash } from 'node:crypto';
import { getConfig } from '@/lib/config';
import { sqlPool } from '@/lib/db/tx';
import { callerOf, RequestLimiter } from '@/lib/http/limit';
import { getLogger } from '@/lib/logger';
import { companyIsReviewedSql, loadLogoImage } from '@/modules/companies';
import { countBy, factsOf } from './facts';
import { isRealCompanySql } from './fictional';
import { count, html, isoDay, many } from './html';
import { hubPage } from './hub-page';
import { jobPage } from './job-page';
import { kindOfSlug } from './kinds';
import { headingOf, listPage } from './list-page';
import { closedOn, findPage, pagesOf, pathOf, ROOT, type Pages } from './pages';
import { getPostedPage, listPostedIds } from './posted';
import { getReport, listReports, reportCsv } from './report';
import { findings, reportPage, reportTitle } from './report-page';
import { readAsked, searchPage } from './search-page';
import { sharePicture, type Picture } from './share-picture';
import { ownFile, siteUrl, wholePage, type PageOf } from './shell';
import { sitemap } from './sitemap';
import { getSnapshot, slugOf, type Snapshot } from './snapshot';

/** One request for anything under /open-jobs, from its address to its answer. */

const HTML = 'text/html; charset=utf-8';
/** A list may be a few minutes old. A page that is gone, or of one job, may not. */
const LIST_KEPT = 'public, max-age=300, stale-while-revalidate=600';
const ALWAYS_ASKED = 'no-cache';
const FOR_A_YEAR = 'public, max-age=31536000, immutable';

/** Room for a person or a crawler; a search walks over every job, so it has less. */
const limits = {
  page: new RequestLimiter(240),
  search: new RequestLimiter(40),
};

const answer = (
  body: string | Uint8Array,
  type: string,
  kept: string,
  status = 200,
  more: Record<string, string> = {},
): Response =>
  new Response(typeof body === 'string' ? body : new Uint8Array(body), {
    status,
    headers: {
      'Content-Type': type,
      'Cache-Control': kept,
      'X-Content-Type-Options': 'nosniff',
      ...more,
    },
  });

const goTo = (path: string, status: 301 | 302): Response =>
  new Response(null, {
    status,
    headers: { Location: `${siteUrl()}${path}`, 'Cache-Control': ALWAYS_ASKED },
  });

/** The same words again are answered with nothing but "unchanged". */
function withTag(request: Request, response: string, type: string, kept: string): Response {
  const tag = `W/"${createHash('sha256').update(response).digest('base64url').slice(0, 22)}"`;
  if (request.headers.get('if-none-match') === tag)
    return new Response(null, { status: 304, headers: { ETag: tag, 'Cache-Control': kept } });
  return answer(response, type, kept, 200, { ETag: tag });
}

/** `unlisted`: gone for a search engine, and nobody says that the job itself is closed. */
function notHere(why: 404 | 410 | 'unlisted', name: string | null): Response {
  const status = why === 'unlisted' ? 410 : why;
  const page: PageOf = {
    title: 'No page here | Rolish',
    description: 'There are no open jobs at this address.',
    path: ROOT,
    isListed: false,
    body: html`<div class="oj">
      <header class="oj-top">
        <div class="wrap">
          <div class="oj-title">
            <h1>
              ${
                name
                  ? `Too few ${name} right now`
                  : why === 'unlisted'
                    ? 'This job is not on this website'
                    : status === 410
                      ? 'This job is closed'
                      : 'There is no page here'
              }
            </h1>
          </div>
          <p class="lede">
            ${
              name
                ? 'We had fewer than we need for a page of their own when we last read the companies’ job boards.'
                : why === 'unlisted'
                  ? 'It may still be open. Ask the company, or use the link they gave you.'
                  : status === 410
                    ? 'The company closed it.'
                    : 'The address may be mistyped.'
            }
          </p>
          <p class="oj-go"><a class="btn" href="${ROOT}">See all open jobs</a></p>
        </div>
      </header>
    </div>`,
  };
  return answer(wholePage(page), HTML, ALWAYS_ASKED, status, { 'X-Robots-Tag': 'noindex' });
}

let drawn: { key: string; pages: Pages; kept: Map<string, string> } | null = null;
const MOST_KEPT = 400;
/** Everything drawn from one state of the jobs, on one day. */
function drawnFrom(snapshot: Snapshot, now: Date) {
  const key = `${snapshot.version}/${isoDay(now.getTime())}`;
  if (drawn?.key !== key) drawn = { key, pages: pagesOf(snapshot), kept: new Map() };
  return drawn;
}

/** The name of a company we hold and may name, for an address that has no page today. */
async function knownCompany(slug: string): Promise<string | null> {
  const { rows } = await sqlPool().query<{ name: string }>(
    `SELECT c.name FROM companies c
     WHERE c.deleted_at IS NULL AND NOT c.is_private AND ${companyIsReviewedSql('c')}
       AND ${isRealCompanySql('c')}`,
  );
  return rows.find((row) => slugOf(row.name) === slug)?.name ?? null;
}

export async function answerJobPages(
  request: Request,
  segments: string[],
  now: Date = new Date(),
): Promise<Response> {
  const config = getConfig();
  if (!config.areJobPagesOn)
    return answer('Not found', 'text/plain; charset=utf-8', ALWAYS_ASKED, 404, {
      'X-Robots-Tag': 'noindex',
    });
  // The same pages must not stand on the app's own address as well.
  const site = siteUrl();
  const host = request.headers.get('host');
  if (site && host === new URL(config.appUrl).host && host !== new URL(site).host) {
    const { pathname, search } = new URL(request.url);
    return new Response(null, { status: 301, headers: { Location: site + pathname + search } });
  }
  const limit = segments[0] === 'search' ? limits.search : limits.page;
  if (!limit.allows(callerOf(request), now.getTime()))
    return answer(
      'Too many requests. Wait a minute and try again.',
      'text/plain; charset=utf-8',
      'no-store',
      429,
      { 'Retry-After': '60' },
    );
  try {
    return await find(request, segments, now);
  } catch (error) {
    getLogger().error('job_pages.not_drawn', { err: error });
    return answer(
      'Something went wrong. Try again in a minute.',
      'text/plain; charset=utf-8',
      'no-store',
      503,
      {
        'Retry-After': '60',
      },
    );
  }
}

async function find(request: Request, segments: string[], now: Date): Promise<Response> {
  const [first = '', second = '', ...more] = segments;
  if (first === 'files') return file(segments.slice(1), now);
  const snapshot = await getSnapshot(now);
  const { pages, kept } = drawnFrom(snapshot, now);

  if (first === 'job')
    return more.length > 0 ? notHere(404, null) : job(second, snapshot, pages, now);
  if (first === 'search' && !second) {
    const asked = readAsked(new URL(request.url).searchParams);
    return answer(wholePage(searchPage(asked, snapshot, pages, now)), HTML, LIST_KEPT, 200, {
      'X-Robots-Tag': 'noindex',
    });
  }
  if (first === 'report')
    return more.length > 0 ? notHere(404, null) : report(request, second, pages);
  if (first === 'sitemap.xml' && !second) {
    const [ids, reports] = await Promise.all([listPostedIds(now), listReports()]);
    const posted = (await Promise.all(ids.map((id) => getPostedPage(id, now)))).flatMap((found) =>
      found.is === 'open' ? [found.job] : [],
    );
    return withTag(
      request,
      sitemap(snapshot, pages, posted, reports),
      'application/xml; charset=utf-8',
      LIST_KEPT,
    );
  }

  const path = [ROOT, ...segments].join('/');
  const known = kept.get(path);
  if (known) return withTag(request, known, HTML, LIST_KEPT);
  let page: PageOf;
  if (!first) {
    const [newest = null] = await listReports();
    page = hubPage(snapshot, pages, now, newest);
  } else {
    const found = await findPage(pages, segments, knownCompany);
    if (found.is === 'unknown') return notHere(404, null);
    if (found.is === 'gone') return notHere(410, found.name);
    if (found.is === 'moved') return goTo(found.to, 302);
    page = await listPage(found.page, snapshot, pages, now);
  }
  const words = wholePage(page);
  if (process.env.NODE_ENV === 'production') {
    if (kept.size >= MOST_KEPT) kept.clear();
    kept.set(path, words);
  }
  return withTag(request, words, HTML, LIST_KEPT);
}

const JOB_ID = /^([1-9]\d{0,8})(?:-|$)/;

async function job(segment: string, snapshot: Snapshot, pages: Pages, now: Date) {
  const id = Number(JOB_ID.exec(segment)?.[1]);
  if (!id) return notHere(404, null);
  const found = await getPostedPage(id, now);
  if (found.is === 'unknown') return notHere(404, null);
  if (found.is === 'gone') return notHere(410, null);
  if (found.is === 'unlisted') return notHere('unlisted', null);
  const path = pathOf.job(id, found.job.title);
  if (path !== `${ROOT}/job/${segment}`) return goTo(path, 301);
  return answer(wholePage(jobPage(found.job, snapshot, pages)), HTML, ALWAYS_ASKED);
}

async function report(request: Request, segment: string, pages: Pages): Promise<Response> {
  const months = await listReports();
  if (!segment) return months[0] ? goTo(pathOf.report(months[0].month), 302) : notHere(404, null);
  const isCsv = segment.endsWith('.csv');
  const found = await getReport(isCsv ? segment.slice(0, -4) : segment);
  if (!found) return notHere(404, null);
  if (isCsv)
    return answer(reportCsv(found), 'text/csv; charset=utf-8', LIST_KEPT, 200, {
      'Content-Disposition': `attachment; filename="rolish-hiring-report-${found.month}.csv"`,
    });
  return withTag(request, wholePage(reportPage(found, months, pages)), HTML, LIST_KEPT);
}

// --- files ----------------------------------------------------------------------------------

const pictures = new Map<string, Uint8Array>();
const MOST_PICTURES = 100;

async function file(segments: string[], now: Date): Promise<Response> {
  const nothing = () => answer('Not found', 'text/plain; charset=utf-8', ALWAYS_ASKED, 404);
  const [name = '', ...rest] = segments;
  if (rest.length === 0 && name.startsWith('pages.')) {
    const kind = name.endsWith('.css') ? 'css' : 'js';
    const own = ownFile(kind);
    // A page drawn a moment before a delivery may ask for the file by its old name.
    return answer(
      own.words,
      kind === 'css' ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8',
      own.name === name ? FOR_A_YEAR : ALWAYS_ASKED,
    );
  }
  if (name === 'logo' && rest.length === 1) {
    const image = await loadLogoImage(rest[0]!.replace(/\.webp$/, ''));
    return image ? answer(image, 'image/webp', FOR_A_YEAR) : nothing();
  }
  const path = segments.join('/');
  if (!/^share(\/[a-z0-9/-]+)?\.png$/.test(path)) return nothing();
  const picture = await pictureOf(
    path
      .slice('share/'.length - 1, -4)
      .split('/')
      .filter(Boolean),
    now,
  );
  if (!picture) return nothing();
  // Drawing one takes a tenth of a second; the same words are the same picture.
  const key = JSON.stringify(picture);
  let bytes = pictures.get(key);
  if (!bytes) {
    bytes = await sharePicture(picture);
    if (pictures.size >= MOST_PICTURES) pictures.clear();
    pictures.set(key, bytes);
  }
  return answer(bytes, 'image/png', 'public, max-age=3600');
}

async function pictureOf(segments: string[], now: Date): Promise<Picture | null> {
  const [first, second = ''] = segments;
  if (first === 'report') {
    const found = await getReport(second);
    return (
      found && {
        heading: reportTitle(found.month),
        sentence: `${count(found.facts.jobs)} open jobs at ${count(found.facts.companies.length)} companies. ${findings(found.facts).pay}.`,
        rows: found.facts.kinds,
      }
    );
  }
  if (first === 'job') {
    const found = JOB_ID.test(second) ? await getPostedPage(Number(second), now) : null;
    if (found?.is !== 'open') return null;
    return {
      heading: found.job.title,
      sentence: `${found.job.companyName}, ${found.job.place}`,
      rows: [],
    };
  }
  const snapshot = await getSnapshot(now);
  const { pages } = drawnFrom(snapshot, now);
  const kindRows = (slugs: string[]) =>
    countBy(slugs).map((row) => ({ ...row, name: kindOfSlug(row.name)!.name }));
  const kindsOf = (jobs: { kind: string | null }[]) =>
    kindRows(jobs.flatMap((each) => (each.kind ? [each.kind] : [])));
  if (!first) {
    const companies = new Set(snapshot.open.map((each) => each.companyId)).size;
    return {
      heading: 'Open jobs in India today',
      sentence: `${count(snapshot.open.length)} jobs, read from ${companies} companies’ own job boards`,
      rows: kindsOf(snapshot.open),
    };
  }
  const page = pages.all.get([ROOT, ...segments].join('/'));
  if (!page) return null;
  const facts = factsOf(page.jobs, closedOn(page, snapshot.closed), now.getTime());
  return {
    heading: headingOf(page),
    sentence:
      page.type === 'company'
        ? `${many(facts.jobs, 'open job')}, from its own job board`
        : `${many(facts.jobs, 'open job')} at ${many(facts.companies.length, 'company', 'companies')}`,
    rows: page.type === 'company' ? kindsOf(page.jobs) : facts.companies,
  };
}
