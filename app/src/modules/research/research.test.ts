import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeWebResearch } from '@/adapters/fakes/fake-web-research';
import { closeDb, getPool } from '@/lib/db';
import { upsertBoardCompany } from '@/modules/companies';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import {
  RESEARCH_MAX_AGE_DAYS,
  RESEARCH_PAGE_BUDGET,
  RESEARCH_PAUSE_MS,
  RESEARCH_RETRY_FAILED_HOURS,
  getCompanyResearch,
  researchCompany,
} from './index';

const DOMAIN = 'lantern.example';
const HOME = `https://${DOMAIN}/`;
const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date('2026-12-01T06:00:00Z');
const later = (days: number) => new Date(T0.getTime() + days * DAY);

async function company(token: string, websiteDomain: string | null): Promise<number> {
  const { id } = await upsertBoardCompany({
    name: `${token} (fictional)`,
    websiteDomain,
    industry: null,
    fundingStage: null,
    sizeBand: null,
    hqLocation: null,
    hasIndiaPresence: null,
    board: { provider: 'greenhouse', token },
    sources: {
      board: { text: 'Public board' },
      ...(websiteDomain ? { websiteDomain: { text: 'Company site' } } : {}),
    },
  });
  return id;
}

interface PageRow {
  id: number;
  url: string;
  kind: string;
  text: string;
  contact_emails: string[];
  deleted_at: Date | null;
}
async function pageRows(companyId: number): Promise<PageRow[]> {
  const result = await getPool().query<PageRow>(
    `SELECT id, url, kind, text, contact_emails, deleted_at
     FROM company_research_pages WHERE company_id = $1 ORDER BY id`,
    [companyId],
  );
  return result.rows;
}
async function runRows(companyId: number) {
  const result = await getPool().query<{
    status: string;
    page_count: number;
    error: string | null;
    fetched_at: Date;
  }>(
    'SELECT status, page_count, error, fetched_at FROM company_research_runs WHERE company_id = $1',
    [companyId],
  );
  return result.rows;
}

/** A small fictional site: home, about, careers, blog and a few pages that are none of those. */
function lanternSite(web: FakeWebResearch): void {
  web.set(HOME, {
    title: 'Lantern Labs (fictional)',
    text: 'We make lamps for night markets.',
    links: [
      `${HOME}pricing`,
      `${HOME}blog`,
      `${HOME}careers`,
      `${HOME}about`,
      `${HOME}company/about-us`,
      `${HOME}blog/a-post-about-us`,
    ],
    emails: ['hello@lantern.example'],
  });
  web.set(`${HOME}about`, { title: 'About', text: 'Founded in a fictional year.' });
  web.set(`${HOME}careers`, {
    title: 'Careers',
    text: 'Write to us.',
    emails: ['Careers@Lantern.example'],
  });
  web.set(`${HOME}blog`, { title: 'Blog', text: 'Notes from the workshop.' });
}

let web: FakeWebResearch;
let companyId: number;
const pauses: number[] = [];
const sleep = async (ms: number) => void pauses.push(ms);
const fetched = () => web.calls.map((call) => call.url);

beforeEach(async () => {
  await resetDatabase();
  web = new FakeWebResearch();
  overridePorts({ webResearch: web });
  pauses.length = 0;
  companyId = await company('lanternlabs', DOMAIN);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('researchCompany', () => {
  it('rejects a company that does not exist', async () => {
    await expect(researchCompany(999_999, { sleep })).rejects.toMatchObject({ code: 'not_found' });
    expect(web.calls).toEqual([]);
  });

  it('reads the home page and one page each of about, careers and blog, and stores them', async () => {
    lanternSite(web);
    const research = await researchCompany(companyId, { now: T0, sleep });

    expect(research).toMatchObject({ companyId, status: 'ok', fetchedAt: T0 });
    expect(research.pages.map((page) => [page.kind, page.url])).toEqual([
      ['home', HOME],
      ['about', `${HOME}about`],
      ['careers', `${HOME}careers`],
      ['blog', `${HOME}blog`],
    ]);
    expect(research.pages[0]).toMatchObject({
      title: 'Lantern Labs (fictional)',
      text: 'We make lamps for night markets.',
      emails: ['hello@lantern.example'],
      fetchedAt: T0,
    });
    expect(research.pages[2]?.emails).toEqual(['careers@lantern.example']);
    expect(research.pages.every((page) => Number.isInteger(page.id))).toBe(true);

    // Only the company's own site was asked, one page after another with a pause between.
    expect(fetched()).toEqual([HOME, `${HOME}about`, `${HOME}careers`, `${HOME}blog`]);
    expect(web.calls.every((call) => call.allowedDomain === DOMAIN)).toBe(true);
    expect(pauses).toEqual([RESEARCH_PAUSE_MS, RESEARCH_PAUSE_MS, RESEARCH_PAUSE_MS]);

    expect(await runRows(companyId)).toEqual([
      { status: 'ok', page_count: 4, error: null, fetched_at: T0 },
    ]);
    expect(await getCompanyResearch(companyId)).toEqual(research);
  });

  it('reuses a stored read inside the age limit without touching the network', async () => {
    lanternSite(web);
    const first = await researchCompany(companyId, { now: T0, sleep });
    web.calls.length = 0;
    const again = await researchCompany(companyId, {
      now: new Date(later(RESEARCH_MAX_AGE_DAYS).getTime() - 1000),
      sleep,
    });
    expect(again).toEqual(first);
    expect(web.calls).toEqual([]);
  });

  it('reads again once the stored read is too old', async () => {
    lanternSite(web);
    await researchCompany(companyId, { now: T0, sleep });
    web.calls.length = 0;
    web.set(`${HOME}about`, { title: 'About', text: 'Rewritten.' });
    const when = later(RESEARCH_MAX_AGE_DAYS);
    const again = await researchCompany(companyId, { now: when, sleep });
    expect(fetched()).toHaveLength(4);
    expect(again.fetchedAt).toEqual(when);
    expect(again.pages.find((page) => page.kind === 'about')?.text).toBe('Rewritten.');
    // Pages are refreshed in place: one live row per address, one run row per company.
    const rows = await pageRows(companyId);
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.deleted_at === null)).toBe(true);
    expect(await runRows(companyId)).toHaveLength(1);
  });

  it('reads again when forced', async () => {
    lanternSite(web);
    await researchCompany(companyId, { now: T0, sleep });
    web.calls.length = 0;
    const forced = await researchCompany(companyId, { now: later(1), force: true, sleep });
    expect(fetched()).toHaveLength(4);
    expect(forced.fetchedAt).toEqual(later(1));
  });

  it('keeps to the page budget and to the company site', async () => {
    expect(RESEARCH_PAGE_BUDGET).toBe(4);
    web.set(HOME, {
      text: 'Home',
      links: [
        `${HOME}about`,
        `${HOME}team`,
        `${HOME}company`,
        `${HOME}careers`,
        `${HOME}jobs`,
        `${HOME}blog`,
        `${HOME}news`,
        'https://other.example/about',
        'https://lantern.example.evil.example/careers',
        'http://lantern.example/blog',
      ],
    });
    for (const path of ['about', 'team', 'company', 'careers', 'jobs', 'blog', 'news']) {
      web.set(`${HOME}${path}`, { text: path });
    }
    const research = await researchCompany(companyId, { now: T0, sleep });
    expect(research.pages).toHaveLength(RESEARCH_PAGE_BUDGET);
    expect(fetched()).toEqual([HOME, `${HOME}team`, `${HOME}jobs`, `${HOME}blog`]);
  });

  it('never reads the home page twice, and stores a page reached twice only once', async () => {
    web.set(HOME, {
      url: 'https://www.lantern.example/',
      text: 'Home',
      links: [HOME, 'https://www.lantern.example/', `${HOME}about`, `${HOME}careers`],
    });
    // /careers redirects to the same address /about was read from.
    web.set(`${HOME}about`, { url: 'https://www.lantern.example/about', text: 'About' });
    web.set(`${HOME}careers`, { url: 'https://www.lantern.example/about', text: 'About' });
    const research = await researchCompany(companyId, { now: T0, sleep });
    expect(fetched()).toEqual([HOME, `${HOME}about`, `${HOME}careers`]);
    expect(research.pages.map((page) => page.url)).toEqual([
      'https://www.lantern.example/',
      'https://www.lantern.example/about',
    ]);
  });

  it('skips a page that fails and keeps the rest', async () => {
    lanternSite(web);
    web.fail(`${HOME}about`, 'timeout');
    web.fail(`${HOME}blog`, 'blocked_by_robots');
    const research = await researchCompany(companyId, { now: T0, sleep });
    expect(research.status).toBe('ok');
    expect(research.pages.map((page) => page.kind)).toEqual(['home', 'careers']);
    expect(fetched()).toHaveLength(4);
    expect(await runRows(companyId)).toMatchObject([
      { status: 'ok', page_count: 2, error: 'about: timeout, blog: blocked_by_robots' },
    ]);
  });

  it('leaves out a page with no text, and is still ok if another page has some', async () => {
    web.set(HOME, { text: '   ', links: [`${HOME}about`] });
    web.set(`${HOME}about`, { text: 'About' });
    const research = await researchCompany(companyId, { now: T0, sleep });
    expect(research.status).toBe('ok');
    expect(research.pages.map((page) => page.kind)).toEqual(['about']);
  });

  it.each(['unreachable', 'timeout', 'not_allowed'] as const)(
    'records "failed" when the home page is %s',
    async (kind) => {
      web.fail(HOME, kind);
      const research = await researchCompany(companyId, { now: T0, sleep });
      expect(research).toEqual({ companyId, status: 'failed', fetchedAt: T0, pages: [] });
      expect(fetched()).toEqual([HOME]);
      expect(await runRows(companyId)).toMatchObject([
        { status: 'failed', page_count: 0, error: `home: ${kind}` },
      ]);
    },
  );

  it.each(['not_found', 'rejected', 'blocked_by_robots', 'too_large', 'not_text'] as const)(
    'records "empty" when the home page answers %s',
    async (kind) => {
      web.fail(HOME, kind);
      const research = await researchCompany(companyId, { now: T0, sleep });
      expect(research).toMatchObject({ status: 'empty', pages: [] });
      expect(await runRows(companyId)).toMatchObject([{ status: 'empty', error: `home: ${kind}` }]);
    },
  );

  it('records "empty" when the site answers with nothing to read', async () => {
    web.set(HOME, { text: '' });
    const research = await researchCompany(companyId, { now: T0, sleep });
    expect(research).toMatchObject({ status: 'empty', pages: [] });
    expect(await runRows(companyId)).toMatchObject([{ status: 'empty', error: 'home: no text' }]);
  });

  it('reuses a failed read for a few hours only, then tries the site again', async () => {
    web.fail(HOME, 'unreachable');
    await researchCompany(companyId, { now: T0, sleep });
    lanternSite(web);
    web.calls.length = 0;
    const hours = (count: number) => new Date(T0.getTime() + count * 60 * 60 * 1000);
    // Soon after: the failure is reused, so a site that is down is not hammered.
    expect((await researchCompany(companyId, { now: hours(1), sleep })).status).toBe('failed');
    expect(web.calls).toEqual([]);
    // A blip must not cost two weeks without research.
    expect(RESEARCH_RETRY_FAILED_HOURS).toBeLessThanOrEqual(12);
    const again = await researchCompany(companyId, {
      now: hours(RESEARCH_RETRY_FAILED_HOURS),
      sleep,
    });
    expect(again.status).toBe('ok');
    expect(again.pages).toHaveLength(4);
  });

  it('a forced read ignores a stored failure', async () => {
    web.fail(HOME, 'unreachable');
    await researchCompany(companyId, { now: T0, sleep });
    lanternSite(web);
    expect((await researchCompany(companyId, { now: later(1), force: true, sleep })).status).toBe(
      'ok',
    );
  });

  it('soft-deletes pages that a later read no longer picks, and never removes a row', async () => {
    lanternSite(web);
    const first = await researchCompany(companyId, { now: T0, sleep });
    const blogId = first.pages.find((page) => page.kind === 'blog')?.id;
    const careersId = first.pages.find((page) => page.kind === 'careers')?.id;

    // The site drops its blog link and moves careers to /jobs.
    web.set(HOME, { text: 'Home, redone.', links: [`${HOME}about`, `${HOME}jobs`] });
    web.set(`${HOME}jobs`, { text: 'Open roles.' });
    const when = later(20);
    const second = await researchCompany(companyId, { now: when, sleep });

    expect(second.pages.map((page) => [page.kind, page.url])).toEqual([
      ['home', HOME],
      ['about', `${HOME}about`],
      ['careers', `${HOME}jobs`],
    ]);
    const rows = await pageRows(companyId);
    expect(rows).toHaveLength(5);
    const dropped = rows.filter((row) => row.deleted_at !== null);
    expect(dropped.map((row) => row.id).sort()).toEqual([blogId, careersId].sort());
    expect(dropped.every((row) => row.deleted_at?.getTime() === when.getTime())).toBe(true);
    // Kept pages keep their rows.
    expect(second.pages[0]?.id).toBe(first.pages[0]?.id);
    expect(second.pages[0]?.text).toBe('Home, redone.');
    expect((await getCompanyResearch(companyId))?.pages).toHaveLength(3);
    expect(await runRows(companyId)).toMatchObject([{ status: 'ok', page_count: 3 }]);
  });

  it('keeps the earlier pages when a later read cannot reach the site', async () => {
    lanternSite(web);
    const first = await researchCompany(companyId, { now: T0, sleep });
    for (const kind of ['unreachable', 'timeout'] as const) {
      web.fail(HOME, kind);
      const research = await researchCompany(companyId, { now: later(30), force: true, sleep });
      // The read failed, and says so; what was read before is still there to use.
      expect(research.status).toBe('failed');
      expect(research.pages.map((page) => page.id)).toEqual(first.pages.map((page) => page.id));
    }
    const rows = await pageRows(companyId);
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.deleted_at === null)).toBe(true);
    expect(await runRows(companyId)).toMatchObject([
      { status: 'failed', page_count: 4, error: 'home: timeout' },
    ]);
    expect((await getCompanyResearch(companyId))?.pages).toHaveLength(4);
  });

  it('still drops the pages when the site answers and has nothing to read', async () => {
    lanternSite(web);
    await researchCompany(companyId, { now: T0, sleep });
    web.set(HOME, { text: '' });
    const research = await researchCompany(companyId, { now: later(30), sleep });
    expect(research).toMatchObject({ status: 'empty', pages: [] });
    expect((await pageRows(companyId)).every((row) => row.deleted_at !== null)).toBe(true);
  });

  it('stores "no_website" for a company with no domain, without any network call', async () => {
    const bare = await company('nodomain', null);
    const research = await researchCompany(bare, { now: T0, sleep });
    expect(research).toEqual({ companyId: bare, status: 'no_website', fetchedAt: T0, pages: [] });
    expect(await runRows(bare)).toMatchObject([{ status: 'no_website', page_count: 0 }]);
    // Asked again, the stored answer comes back unchanged.
    expect(await researchCompany(bare, { now: later(3), sleep })).toEqual(research);
    expect(web.calls).toEqual([]);
  });

  it('keeps each company to its own site and its own pages', async () => {
    lanternSite(web);
    const other = await company('harbourworks', 'harbour.example');
    web.set('https://harbour.example/', {
      text: 'Harbour home',
      // A link to another company's site is never followed.
      links: [`${HOME}about`, 'https://harbour.example/about'],
    });
    web.set('https://harbour.example/about', { text: 'Harbour about' });
    await researchCompany(companyId, { now: T0, sleep });
    web.calls.length = 0;
    const research = await researchCompany(other, { now: T0, sleep });
    expect(web.calls).toEqual([
      { url: 'https://harbour.example/', allowedDomain: 'harbour.example' },
      { url: 'https://harbour.example/about', allowedDomain: 'harbour.example' },
    ]);
    expect(research.pages.map((page) => page.text)).toEqual(['Harbour home', 'Harbour about']);
    expect((await getCompanyResearch(companyId))?.pages).toHaveLength(4);
  });

  it('reads a company once when two callers ask at the same moment', async () => {
    lanternSite(web);
    const [a, b] = await Promise.all([
      researchCompany(companyId, { now: T0, sleep }),
      researchCompany(companyId, { now: T0, sleep }),
    ]);
    expect(fetched()).toHaveLength(4);
    expect(a).toEqual(b);
    expect(await pageRows(companyId)).toHaveLength(4);
  });

  it('stores nothing when the caller stops the read', async () => {
    lanternSite(web);
    const controller = new AbortController();
    const stopping = async () => controller.abort();
    await expect(
      researchCompany(companyId, { now: T0, signal: controller.signal, sleep: stopping }),
    ).rejects.toThrow();
    expect(await runRows(companyId)).toEqual([]);
    expect(await pageRows(companyId)).toEqual([]);
    expect(await getCompanyResearch(companyId)).toBeNull();
  });

  it('cuts what a page returns to what the table holds', async () => {
    web.set(HOME, {
      title: 'T'.repeat(400),
      text: 'x'.repeat(25_000),
      emails: [
        ...Array.from({ length: 30 }, (_, index) => `p${index}@lantern.example`),
        `${'a'.repeat(260)}@lantern.example`,
      ],
      links: [`${HOME}about`],
    });
    web.set(`${HOME}about`, { url: `${HOME}${'a'.repeat(600)}`, text: 'Too long an address.' });
    const research = await researchCompany(companyId, { now: T0, sleep });
    expect(research.pages).toHaveLength(1);
    expect(research.pages[0]?.title).toHaveLength(300);
    expect(research.pages[0]?.text).toHaveLength(20_000);
    expect(research.pages[0]?.emails).toHaveLength(20);
  });

  it('does not hide a reader that is switched off as a finding about the site', async () => {
    overridePorts({
      webResearch: Object.assign(new FakeWebResearch(), {
        fetchPage: async () => {
          throw new Error('The web research service is switched off in this environment.');
        },
      }),
    });
    await expect(researchCompany(companyId, { now: T0, sleep })).rejects.toThrow(/switched off/);
    expect(await runRows(companyId)).toEqual([]);
  });
});

describe('getCompanyResearch', () => {
  it('is null for a company that has never been read', async () => {
    expect(await getCompanyResearch(companyId)).toBeNull();
  });
});
