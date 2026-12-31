import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { getCatalogue } from '@/modules/job-search';
import { readNewPostings } from '@/modules/job-search/facts';
import { postRole, setRoleOpen, updatePostedRole, type RoleInput } from '@/modules/hiring/roles';
import { forgetRoles, searchRoles } from '@/modules/preview';
import { loadPublicPostings, loadStillOpen } from '@/modules/preview/queries';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addVerifiedHiringUser, type VerifiedHiring } from '@/test/hiring';
import { useTestPorts } from '@/test/ports';
import { addCompany, addOpenRole } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { answerJobPages, similarJobsLink } from './index';
import { html } from './html';
import { kindOf } from './kinds';
import { makeReport, reportFactsOf } from './report';
import { forgetSnapshot, getSnapshot } from './snapshot';

const SITE = 'https://site.example.test';
const NOW = new Date('2026-12-28T06:00:00Z');
const DAY = 86_400_000;
const CITY = 'Bengaluru';

async function get(path: string, headers: Record<string, string> = {}, now = NOW) {
  forgetSnapshot();
  const url = new URL(`/open-jobs${path}`, SITE);
  const segments = url.pathname.split('/').slice(2).filter(Boolean);
  const response = await answerJobPages(
    new Request(url, { headers: { host: url.host, ...headers } }),
    segments,
    now,
  );
  return { status: response.status, headers: response.headers, words: await response.text() };
}
const goesTo = (answer: { headers: Headers }) => answer.headers.get('location');
const structured = (words: string) =>
  [...words.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(
    (match) => JSON.parse(match[1]!)['@graph'] as Record<string, unknown>[],
  );
const posting = (words: string) => structured(words).find((one) => one['@type'] === 'JobPosting');

const readBoard = (companyId: number, at = new Date(NOW.getTime() - DAY)) =>
  getPool().query(
    `INSERT INTO role_sync_runs (company_id, status, started_at, finished_at)
     VALUES ($1, 'succeeded', $2, $2)`,
    [companyId, at],
  );

/** The helper's links stand at an address nobody can own, which marks a sample role. */
const realLinks = () =>
  getPool().query(
    `UPDATE roles SET apply_url = replace(apply_url, 'jobs.example.test', 'jobs.board.in')`,
  );

let boards: number[];
/** `count` open jobs, one after the other at each of the companies. */
async function jobs(count: number, title: string, city = CITY, at = boards) {
  const ids: number[] = [];
  for (let i = 0; i < count; i += 1)
    ids.push(
      await addOpenRole({ companyId: at[i % at.length]!, title: `${title} ${i + 1}`, city }),
    );
  await realLinks();
  return ids;
}

beforeEach(async () => {
  await resetDatabase();
  Object.assign(process.env, {
    JOB_PAGES_ENABLED: '1',
    SITE_URL: SITE,
    APP_URL: 'https://app.example.test',
  });
  resetConfig();
  forgetSnapshot();
  useTestPorts();
  boards = [];
  for (const name of ['Lantern Freight', 'Tidewater Pay', 'Basket Lane', 'Harbour Foods']) {
    const id = await addCompany(name);
    await readBoard(id);
    boards.push(id);
  }
});
afterEach(() => {
  for (const name of [
    'JOB_PAGES_ENABLED',
    'SITE_URL',
    'APP_URL',
    'INVITED_EMAILS',
    'TRUSTED_PROXY_HOPS',
  ])
    delete process.env[name];
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

describe('the switch', () => {
  it('answers 404 to every address while it is off', async () => {
    await jobs(12, 'Product Manager');
    delete process.env.JOB_PAGES_ENABLED;
    resetConfig();
    for (const path of [
      '',
      '/product-manager',
      '/sitemap.xml',
      '/report',
      '/search',
      '/files/share.png',
    ])
      expect((await get(path)).status, path).toBe(404);
  });

  it('leads from a closed job to open ones of its kind, and nowhere while it is off', () => {
    expect(similarJobsLink('Senior Product Manager, Payouts')).toBe(
      `${SITE}/open-jobs/search?kind=product-manager`,
    );
    expect(similarJobsLink('Chief Kite Flyer')).toBe(`${SITE}/open-jobs`);
    expect(similarJobsLink(null)).toBe(`${SITE}/open-jobs`);
    delete process.env.JOB_PAGES_ENABLED;
    resetConfig();
    expect(similarJobsLink(null)).toBeNull();
  });

  it('sends a reader on the address of the app to the website', async () => {
    const answer = await get('/product-manager?x=1', { host: 'app.example.test' });
    expect(answer.status).toBe(301);
    expect(goesTo(answer)).toBe(`${SITE}/open-jobs/product-manager?x=1`);
  });
});

describe('a board that asks search engines to stay out', () => {
  it('has its jobs nowhere in public, and still shows them to people who are signed in', async () => {
    await jobs(12, 'Product Manager');
    const hidden = await addCompany('Quiet Kitchens');
    await readBoard(hidden);
    for (let i = 0; i < 12; i += 1)
      await addOpenRole({
        companyId: hidden,
        title: `Data Analyst ${i}`,
        city: CITY,
        provider: 'keka',
      });
    await realLinks();
    for (const path of [
      '',
      '/product-manager',
      '/in/bengaluru',
      '/search?q=analyst',
      '/sitemap.xml',
    ])
      expect((await get(path)).words, path).not.toMatch(
        /Quiet Kitchens|quiet-kitchens|Data Analyst/,
      );
    expect((await getSnapshot(NOW)).open).toHaveLength(12);
    forgetRoles();
    process.env.PREVIEW_ENABLED = '1';
    resetConfig();
    const answers = { kind: 'data', years: '3', place: CITY };
    expect(await searchRoles(answers, { now: NOW.getTime() })).toEqual({ roles: [], near: [] });
    const { rows } = await getPool().query('SELECT id FROM roles WHERE company_id = $1', [hidden]);
    expect((await loadStillOpen(rows.map((row) => row.id))).size).toBe(0);
    expect(await loadPublicPostings(rows.map((row) => row.id))).toEqual([]);
    delete process.env.PREVIEW_ENABLED;
    // The list signed-in people search has them.
    const { open } = await getCatalogue(NOW);
    expect(open.filter((job) => job.companyId === hidden)).toHaveLength(12);
  });
});

describe('which pages there are', () => {
  it('needs ten jobs at three companies, for a kind, a city and the two together', async () => {
    await jobs(9, 'Product Manager');
    await jobs(1, 'Product Manager, Pune', 'Pune');
    await jobs(2, 'Designer');
    expect((await get('/product-manager')).status).toBe(200);
    expect((await get('/in/bengaluru')).status).toBe(200);
    // Nine: the page of the kind holds them.
    const pair = await get('/product-manager/bengaluru');
    expect(pair.status).toBe(302);
    expect(goesTo(pair)).toBe(`${SITE}/open-jobs/product-manager`);
    expect((await get('/designer')).status).toBe(410);
    expect((await get('/in/pune')).status).toBe(410);
    expect((await get('/in/atlantis')).status).toBe(404);
    expect((await get('/astronaut')).status).toBe(404);
  });

  it('has no page for a kind that is almost all one company', async () => {
    await jobs(20, 'Product Manager', CITY, [boards[0]!]);
    await jobs(2, 'Product Manager, Growth', CITY, [boards[1]!, boards[2]!]);
    expect((await get('/product-manager')).status).toBe(410);
  });

  it('has no second page that says nearly the same as the first', async () => {
    await jobs(20, 'Product Manager');
    await jobs(4, 'Sales Manager', 'Pune');
    // All of them are in Bengaluru: "in Bengaluru" would be the same page again.
    expect((await get('/product-manager/bengaluru')).status).toBe(302);
    await jobs(10, 'Product Manager, Payments', 'Pune');
    expect((await get('/product-manager/bengaluru')).status).toBe(200);
  });

  it('gives a company a page from five jobs on, and says whose jobs these are', async () => {
    await jobs(5, 'Product Manager', CITY, [boards[0]!]);
    await jobs(4, 'Designer', CITY, [boards[1]!]);
    const page = await get('/companies/lantern-freight');
    expect(page.status).toBe(200);
    expect(page.words).toContain('Lantern Freight did not ask us to show them');
    expect(page.words).toContain('Nobody from Lantern Freight is on Rolish yet.');
    expect((await get('/companies/tidewater-pay')).status).toBe(410);
    expect((await get('/companies/nobody-we-know')).status).toBe(404);
  });

  it('goes as soon as jobs close, and leaves the sitemap', async () => {
    const ids = await jobs(10, 'Product Manager');
    expect((await get('/sitemap.xml')).words).toContain('/open-jobs/product-manager<');
    await getPool().query('UPDATE roles SET closed_at = $2, updated_at = now() WHERE id = $1', [
      ids[0],
      NOW,
    ]);
    expect((await get('/product-manager')).status).toBe(410);
    expect((await get('/sitemap.xml')).words).not.toContain('/open-jobs/product-manager<');
  });

  it('forgets a job board nobody could read for a week', async () => {
    await jobs(12, 'Product Manager');
    expect((await get('/product-manager', {}, new Date(NOW.getTime() + 5 * DAY))).status).toBe(200);
    expect((await get('/product-manager', {}, new Date(NOW.getTime() + 8 * DAY))).status).toBe(410);
  });
});

describe('what is never listed', () => {
  it('is a job somebody added, and one at a company nobody reviewed', async () => {
    const ids = await jobs(12, 'Product Manager');
    const asha = await createTestUser('asha');
    await getPool().query(
      `UPDATE roles SET title = 'Product Manager, Secret', owner_user_id = $2, provider = 'added',
         india_fit = 'elsewhere' WHERE id = $1`,
      [ids[0], asha],
    );
    const own = await addCompany('Quiet Harbour', { createdBy: asha });
    await readBoard(own);
    await addOpenRole({ companyId: own, title: 'Product Manager, Unreviewed' });
    for (const path of [
      '',
      '/product-manager',
      '/in/bengaluru',
      '/search?q=product',
      '/sitemap.xml',
    ]) {
      const { words } = await get(path);
      expect(words, path).not.toContain('Secret');
      expect(words, path).not.toContain('Unreviewed');
      expect(words, path).not.toContain('Quiet Harbour');
    }
    expect((await get(`/job/${ids[0]}`)).status).toBe(404);
  });

  it('gives a job from a job board no page and no JobPosting', async () => {
    const [id] = await jobs(12, 'Product Manager');
    expect((await get(`/job/${id}`)).status).toBe(404);
    const { words } = await get('/product-manager');
    expect(words).not.toContain('JobPosting');
    expect(words).not.toContain('ItemList');
    expect(words).toContain('https://jobs.board.in/');
  });
});

describe('sample companies and roles', () => {
  const PLACES = [
    '',
    '/product-manager',
    '/product-manager/bengaluru',
    '/in/bengaluru',
    '/companies/lantern-freight',
    '/search',
    '/search?q=product',
    '/sitemap.xml',
  ];

  it('reach no page, no count, no sitemap and no picture, however they are marked', async () => {
    await jobs(16, 'Product Manager');
    // What makes the pair a page of its own.
    await jobs(8, 'Product Manager, Growth', 'Pune');
    const before = new Map<string, string>();
    const plain = (words: string) => words.replace(/\s+/g, ' ');
    for (const path of PLACES) before.set(path, plain((await get(path)).words));
    const picture = (await get('/files/share/product-manager.png')).headers.get('etag');

    const add = async (name: string, columns = {}, count = 12) => {
      const id = await addCompany(name);
      await readBoard(id);
      for (const [column, value] of Object.entries(columns))
        await getPool().query(`UPDATE companies SET ${column} = $2 WHERE id = $1`, [id, value]);
      return { id, roles: await jobs(count, 'Product Manager, Sample', CITY, [id]) };
    };
    await add('Paper Moon (fictional)');
    await add('Paper Sun (Fictional)');
    await add('Paper Star', { website_domain: 'paperstar.example' });
    await add('Paper Comet', { email_domain: 'mail.papercomet.test' });
    await jobs(3, 'Product Manager (fictional)');
    // A sample job board: its links lead to an address nobody can own.
    const board = await add('Paper Planet');
    await getPool().query(`UPDATE roles SET apply_url = 'https://x.invalid/1' WHERE id = ANY($1)`, [
      board.roles,
    ]);

    for (const path of PLACES) expect(plain((await get(path)).words), path).toBe(before.get(path));
    expect((await get('/files/share/product-manager.png')).headers.get('etag')).toBe(picture);
    for (const slug of ['paper-moon-fictional', 'paper-sun-fictional', 'paper-star', 'paper-comet'])
      expect((await get(`/companies/${slug}`)).status, slug).toBe(404);
    // A real company on our books whose only jobs are samples: known, and with nothing to show.
    expect((await get('/companies/paper-planet')).status).toBe(410);
  });

  it('are not in the monthly report', async () => {
    for (let i = 0; i < 18; i += 1) {
      const id = await addCompany(`Company ${String.fromCharCode(65 + i)}`);
      await readBoard(id);
      boards.push(id);
    }
    await jobs(310, 'Product Manager');
    const sample = await addCompany('Paper Moon (fictional)');
    await readBoard(sample);
    await jobs(20, 'Product Manager', CITY, [sample]);
    await getPool().query(`UPDATE roles SET description_text = '4+ years of experience. SQL.'`);
    await readNewPostings();
    forgetSnapshot();
    const facts = reportFactsOf(await getSnapshot(NOW), NOW)!;
    expect(facts.jobs).toBe(310);
    expect(facts.companies).toHaveLength(22);
    expect(JSON.stringify(facts)).not.toMatch(/fictional/i);
  });
});

describe('a page', () => {
  it('shows three jobs of a group, and holds the link of every one of them', async () => {
    const ids = await jobs(24, 'Product Manager');
    const { words } = await get('/product-manager');
    for (const id of ids) expect(words).toContain(`id="job-${id}"`);
    const first = words.slice(words.indexOf('oj-group'), words.indexOf('<details class="oj-rest"'));
    expect(first.match(/id="job-/g)).toHaveLength(3);
  });

  it('says how many opened before the weeks it draws', async () => {
    const ids = await jobs(200, 'Product Manager');
    await getPool().query(
      `UPDATE roles SET posted_at = '2026-01-05', updated_at = now() WHERE id = ANY($1)`,
      [ids.slice(0, 40)],
    );
    const { words } = await get('/product-manager');
    expect(words.replace(/\s+/g, ' ')).toMatch(/<b>40<\/b> opened earlier, before 19 Oct/);
  });

  it('names itself, its place and its own address, and runs nothing written in it', async () => {
    await jobs(12, 'Product Manager');
    await getPool().query(
      `UPDATE roles SET title = 'Product Manager <script>alert(1)</script>', updated_at = now()
       WHERE id = (SELECT min(id) FROM roles)`,
    );
    const { words, headers } = await get('/product-manager');
    expect(words).toContain(`<link rel="canonical" href="${SITE}/open-jobs/product-manager"`);
    expect(words).not.toContain('<script>alert');
    expect(words).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(words).not.toMatch(/ style="/);
    expect(words).not.toMatch(/noindex/);
    expect(structured(words).map((one) => one['@type'])).toContain('BreadcrumbList');
    expect(headers.get('cache-control')).toContain('public');
    const again = await get('/product-manager', { 'if-none-match': headers.get('etag')! });
    expect(again.status).toBe(304);
  });

  it('finds jobs by word, kind, city and years, and is not for search engines', async () => {
    await jobs(3, 'Product Manager');
    await jobs(2, 'Designer', 'Pune');
    await getPool().query(
      `UPDATE roles SET description_text = '4+ years of experience.'
       WHERE id = (SELECT min(id) FROM roles)`,
    );
    await readNewPostings();
    const all = await get('/search?q=product');
    expect(all.headers.get('x-robots-tag')).toBe('noindex');
    expect(all.words.match(/id="job-/g)).toHaveLength(3);
    expect((await get('/search?city=pune')).words.match(/id="job-/g)).toHaveLength(2);
    expect((await get('/search?q=%3Cb%3Ex')).words).toContain('&lt;b&gt;x');
  });

  it('finds a city by any of its names, offers every place with a job, and remote ones', async () => {
    await jobs(2, 'Designer', 'Delhi NCR');
    await jobs(1, 'Product Manager', 'Bengaluru');
    const [remote] = await jobs(1, 'Writer', 'Jaipur');
    await getPool().query(
      `UPDATE roles SET india_fit = 'remote_india', is_remote = true WHERE id = $1`,
      [remote],
    );
    const found = async (query: string) =>
      (await get(`/search?${query}`)).words.match(/id="job-/g)?.length ?? 0;
    for (const q of ['gurugram', 'gurgaon', 'new+delhi', 'designer+gurugram'])
      expect(await found(`q=${q}`), q).toBe(2);
    expect(await found('q=bangalore')).toBe(1);
    expect(await found('q=bangalore+designer')).toBe(0);
    expect(await found('city=remote')).toBe(1);
    // None of these has ten jobs, so none has a page of its own.
    const { words } = await get('/search');
    for (const slug of ['remote', 'delhi-ncr', 'bengaluru', 'jaipur'])
      expect(words).toContain(`<option value="${slug}"`);
    expect(words).not.toContain('<option value="pune"');
  });

  it('slows down whoever asks without end', async () => {
    process.env.TRUSTED_PROXY_HOPS = '1';
    resetConfig();
    const headers = { 'x-forwarded-for': '203.0.113.9' };
    let last = 200;
    for (let i = 0; i < 45 && last !== 429; i += 1) last = (await get('/search', headers)).status;
    expect(last).toBe(429);
  });
});

describe('a role posted on Rolish', () => {
  const ROLE: RoleInput = {
    title: 'Senior Product Manager, Ledger',
    workMode: 'hybrid',
    location: 'Bengaluru',
    description:
      'Own the ledger that small merchants reconcile against.\n\n- Talk to merchants\n- Ship <b>weekly</b>',
    skills: ['Payments', 'SQL'],
    experienceMinYears: 4,
    experienceMaxYears: 8,
    payMinInr: 3_000_000,
    payMaxInr: 4_500_000,
    applyMethod: 'kaam',
    applyLink: null,
    mayBeListed: true,
  };
  let meera: VerifiedHiring;
  const post = async (more: Partial<RoleInput> = {}) => {
    const { roleId } = await postRole(meera.actor, { ...ROLE, ...more }, { now: NOW });
    await getPool().query('UPDATE posted_roles SET updated_at = $2 WHERE role_id = $1', [
      roleId,
      NOW,
    ]);
    return roleId;
  };
  const page = async (id: number, now = NOW) => {
    const first = await get(`/job/${id}`, {}, now);
    return first.status === 301
      ? get(new URL(goesTo(first)!).pathname.replace('/open-jobs', ''), {}, now)
      : first;
  };
  beforeEach(async () => {
    meera = await addVerifiedHiringUser('meera', 'meera@harbourline.in', {
      companyName: 'Harbourline',
    });
    await getPool().query('UPDATE companies SET reviewed_at = now() WHERE id = $1', [
      meera.companyId,
    ]);
  });

  it('has a page with everything Google requires of a JobPosting, all of it to be read', async () => {
    const id = await post();
    const { status, words, headers } = await page(id);
    expect(status).toBe(200);
    expect(headers.get('cache-control')).toBe('no-cache');
    const data = posting(words)!;
    expect(data).toMatchObject({
      title: ROLE.title,
      datePosted: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      validThrough: '2027-02-26T06:00:00.000Z',
      hiringOrganization: { '@type': 'Organization', name: 'Harbourline' },
      jobLocation: {
        address: { '@type': 'PostalAddress', addressLocality: 'Bengaluru', addressCountry: 'IN' },
      },
      baseSalary: {
        currency: 'INR',
        value: { minValue: 3_000_000, maxValue: 4_500_000, unitText: 'YEAR' },
      },
    });
    expect(data).not.toHaveProperty('directApply');
    expect(data.description).toContain('<li>Ship &lt;b&gt;weekly&lt;/b&gt;</li>');
    for (const said of [
      'small merchants reconcile',
      'Talk to merchants',
      'Payments, SQL',
      'Bengaluru',
    ])
      expect(words.replace(/<script[\s\S]*?<\/script>/g, '')).toContain(said);
    expect((await get('/sitemap.xml')).words).toContain(
      `/open-jobs/job/${id}-senior-product-manager`,
    );
  });

  it('is said to be remote only when all of it is, and then for people in India', async () => {
    const data = posting(
      (await page(await post({ workMode: 'remote', location: 'India' }))).words,
    )!;
    expect(data).toMatchObject({
      jobLocationType: 'TELECOMMUTE',
      applicantLocationRequirements: { '@type': 'Country', name: 'India' },
    });
    expect(data).not.toHaveProperty('jobLocation');
  });

  it('has a page for work abroad, with its own country, places and currency', async () => {
    const id = await post({
      workMode: 'onsite',
      location: 'Dubai',
      morePlaces: ['Abu Dhabi'],
      payCurrency: 'AED',
      payMinInr: 240_000,
      payMaxInr: 300_000,
    });
    const { status, words } = await page(id);
    expect(status).toBe(200);
    expect(words).toMatch(/AED\s240,000/);
    const data = posting(words)!;
    expect(data).toMatchObject({
      jobLocation: [
        { address: { addressLocality: 'Dubai', addressCountry: 'AE' } },
        { address: { addressLocality: 'Abu Dhabi', addressCountry: 'AE' } },
      ],
      baseSalary: { currency: 'AED', value: { minValue: 240_000, maxValue: 300_000 } },
    });
    const remote = await page(
      await post({ title: 'Designer, Ledger', workMode: 'remote', location: 'Singapore' }),
    );
    expect(remote.words).toContain('Remote in Singapore');
    expect(posting(remote.words)).toMatchObject({
      applicantLocationRequirements: { name: 'Singapore' },
    });
  });

  it('never calls an open job closed', async () => {
    // Posted before places were asked about: a page, and nothing made up for Google.
    const old = await post();
    await getPool().query(
      `UPDATE role_locations SET name = 'Nowhere Hill', india_city = NULL, is_india = false WHERE role_id = $1`,
      [old],
    );
    await getPool().query(`UPDATE roles SET india_fit = 'elsewhere' WHERE id = $1`, [old]);
    const shown = await page(old);
    expect(shown.status).toBe(200);
    expect(shown.words).toContain('Nowhere Hill');
    expect(posting(shown.words)).toBeUndefined();
    const id = await post({ title: 'Designer, Ledger', mayBeListed: false });
    const unlisted = await page(id);
    expect(unlisted.status).toBe(410);
    expect(unlisted.words).not.toContain('is closed');
    expect(unlisted.words).toContain('may still be open');
    await setRoleOpen(meera.actor, id, false);
    expect((await page(id)).words).toContain('This job is closed');
  });

  it('is gone with 410 the moment it closes, and when the company takes it off', async () => {
    const id = await post();
    expect((await page(id)).status).toBe(200);
    await getPool().query(`UPDATE companies SET name = 'Harbourline (fictional)' WHERE id = $1`, [
      meera.companyId,
    ]);
    expect((await page(id)).status).toBe(410);
    expect((await get('/sitemap.xml')).words).not.toContain('/open-jobs/job/');
    await getPool().query(`UPDATE companies SET name = 'Harbourline' WHERE id = $1`, [
      meera.companyId,
    ]);
    await setRoleOpen(meera.actor, id, false);
    expect((await page(id)).status).toBe(410);
    expect((await get('/sitemap.xml')).words).not.toContain('/open-jobs/job/');
    const other = await post({ title: 'Designer, Ledger' });
    await updatePostedRole(meera.actor, other, {
      ...ROLE,
      title: 'Designer, Ledger',
      mayBeListed: false,
    });
    expect((await page(other)).status).toBe(410);
  });

  it('is gone after sixty days, without agreement, and on hold', async () => {
    const id = await post();
    expect((await page(id, new Date(NOW.getTime() + 61 * DAY))).status).toBe(410);
    const { mayBeListed: _, ...unasked } = ROLE;
    const { roleId } = await postRole(
      meera.actor,
      { ...unasked, title: 'Nobody was asked' },
      { now: NOW },
    );
    expect((await page(roleId)).status).toBe(410);
    expect((await get('/search?q=nobody')).words).not.toContain('Nobody was asked');
    await getPool().query(
      `UPDATE companies SET held_at = now(), hold_reason = 'declined', held_by = 'staff' WHERE id = $1`,
      [meera.companyId],
    );
    expect((await page(id)).status).toBe(410);
  });

  it('is listed while Rolish is for invited people only if everybody can apply', async () => {
    const id = await post();
    const outside = await post({
      title: 'Engineer, Ledger',
      applyMethod: 'link',
      applyLink: 'https://harbourline.in/jobs/1',
    });
    process.env.INVITED_EMAILS = 'asha@example.test';
    resetConfig();
    expect((await page(id)).status).toBe(410);
    const { status, words } = await page(outside);
    expect(status).toBe(200);
    expect(words).toContain('href="https://harbourline.in/jobs/1"');
  });
});

describe('the monthly report', () => {
  it('is not made from too few jobs', async () => {
    await jobs(12, 'Product Manager');
    expect(await makeReport(await getSnapshot(NOW), NOW)).toBe(false);
    expect((await get('/report')).status).toBe(404);
  });

  it('is counted once a month and stays as it was', async () => {
    for (let i = 0; i < 18; i += 1) {
      const id = await addCompany(`Company ${String.fromCharCode(65 + i)}`);
      await readBoard(id);
      boards.push(id);
    }
    const ids = await jobs(320, 'Product Manager');
    await getPool().query(`UPDATE roles SET description_text = '4+ years of experience. SQL.'`);
    await readNewPostings();
    forgetSnapshot();
    const snapshot = await getSnapshot(NOW);
    expect(reportFactsOf(snapshot, NOW)).toMatchObject({ jobs: 320, payStated: 0 });
    expect(await makeReport(snapshot, NOW)).toBe(true);
    await getPool().query(
      'UPDATE roles SET closed_at = $1, updated_at = now() WHERE id = ANY($2)',
      [NOW, ids.slice(0, 10)],
    );
    forgetSnapshot();
    expect(await makeReport(await getSnapshot(NOW), NOW)).toBe(false);
    expect(goesTo(await get('/report'))).toBe(`${SITE}/open-jobs/report/2026-12`);
    expect((await get('/report/2026-12')).words).toContain('320 open jobs');
    expect((await get('/report/2026-12.csv')).words).toContain(
      '2026-12,2026-12-28,"All","Open jobs",320',
    );
    expect((await get('/report/2026-11')).status).toBe(404);
  });
});

describe('words', () => {
  it('escapes whatever it is given, once', () => {
    const inner = html`<b>${'a & "b"'}</b>`;
    expect(html`<p>${inner}${false}${null}</p>`.text).toBe('<p><b>a &amp; &quot;b&quot;</b></p>');
  });

  it('reads the kind of work from a title', () => {
    expect(kindOf('Senior Product Manager, Payments')).toBe('product-manager');
    expect(kindOf('Staff Software Engineer, Backend')).toBe('software-engineer');
    expect(kindOf('Engineering Manager')).toBe('engineering-manager');
    expect(kindOf('Chief of Something Else')).toBeNull();
  });
});
