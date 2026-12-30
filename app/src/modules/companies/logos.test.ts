import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeWebResearch } from '@/adapters/fakes/fake-web-research';
import { GET } from '@/app/api/logos/[hash]/route';
import { closeDb, getPool } from '@/lib/db';
import { resetConfig } from '@/lib/config';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { pngIcon } from '@/test/icons';
import { addCompany } from '@/test/roles';
import { createTestUser } from '@/test/users';
import { lookForLogo, sweepLogos } from './find-logo';
import {
  COMPANY_LOGO_JOB,
  companyLogosByName,
  getCompanyLogos,
  holdCompany,
  liftCompanyHold,
  queueCompanyLogo,
  upsertBoardCompany,
  upsertSampleCompany,
} from './index';

const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date('2026-12-28T06:00:00Z');
const later = (days: number) => new Date(T0.getTime() + days * DAY);
const HOME = 'https://lantern.example/';

let web: FakeWebResearch;
beforeEach(async () => {
  await resetDatabase();
  resetPorts();
  web = new FakeWebResearch();
  overridePorts({ webResearch: web });
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

async function company(domain: string | null = 'lantern.example', createdBy?: number) {
  const id = await addCompany(`Lantern ${Math.random()} (fictional)`, { createdBy });
  await getPool().query('UPDATE companies SET website_domain = $2 WHERE id = $1', [id, domain]);
  return id;
}
async function withIcon(colour?: string) {
  const icon = { url: `${HOME}touch.png`, isApple: true, type: null, sizes: '180x180' };
  web.set(HOME, { text: '', icons: [icon] });
  web.setImage(icon.url, await pngIcon(180, 180, colour));
}
const row = async (id: number) =>
  (await getPool().query('SELECT * FROM company_logos WHERE company_id = $1', [id])).rows[0];
const jobs = async () =>
  (
    await getPool().query<{ id: number }>(
      `SELECT (payload->>'companyId')::int AS id FROM jobs WHERE kind = $1 ORDER BY jobs.id`,
      [COMPANY_LOGO_JOB],
    )
  ).rows.map((job) => job.id);
const logoOf = async (id: number) => (await getCompanyLogos([id])).get(id) ?? null;
const open = (hash: string) =>
  GET(new Request(`http://localhost/api/logos/${hash}`), { params: Promise.resolve({ hash }) });
const hashOf = (address: string | null) => address?.split('/').at(-1) ?? '';

describe('looking for a logo', () => {
  it('stores a picture of ours and serves it by its hash for a year', async () => {
    const id = await company();
    await withIcon();
    await lookForLogo({ companyId: id }, { now: T0 });
    expect(await row(id)).toMatchObject({ outcome: 'found', looked_at: T0 });
    const address = await logoOf(id);
    expect(address).toMatch(/^\/api\/logos\/[0-9a-f]{64}$/);
    const response = await open(hashOf(address));
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'image/webp',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.toString('latin1', 8, 12)).toBe('WEBP');
  });

  it('goes on to the next icon when one is refused, and to the usual places without a page', async () => {
    const id = await company();
    web.fail(HOME, 'too_large');
    web.setImage(`${HOME}apple-touch-icon.png`, Buffer.from('<svg/>'));
    web.setImage(`${HOME}favicon.ico`, await pngIcon(32));
    await lookForLogo({ companyId: id }, { now: T0 });
    expect((await row(id)).outcome).toBe('found');
  });

  it.each([
    ['unreachable', 'unreachable'],
    ['timeout', 'unreachable'],
    ['not_allowed', 'blocked'],
    ['blocked_by_robots', 'blocked'],
  ] as const)('a site that is %s is left alone for 30 days', async (kind, outcome) => {
    const id = await company();
    web.fail(HOME, kind);
    await lookForLogo({ companyId: id }, { now: T0 });
    expect((await row(id)).outcome).toBe(outcome);
    expect(web.calls).toHaveLength(1);
    await lookForLogo({ companyId: id }, { now: later(29) });
    expect(web.calls).toHaveLength(1);
    await lookForLogo({ companyId: id }, { now: later(30) });
    expect(web.calls).toHaveLength(2);
    expect(await logoOf(id)).toBeNull();
  });

  it('says when a site has no icon that will do', async () => {
    const id = await company();
    web.set(HOME, { text: '' });
    await lookForLogo({ companyId: id }, { now: T0 });
    expect((await row(id)).outcome).toBe('no_icon');
  });

  it('two at once read the site once', async () => {
    const id = await company();
    await withIcon();
    await Promise.all([
      lookForLogo({ companyId: id }, { now: T0 }),
      lookForLogo({ companyId: id }, { now: new Date(T0.getTime() + 5) }),
    ]);
    expect(web.calls.filter(({ url }) => url === HOME)).toHaveLength(1);
  });

  it('tries again after a day when the worker stopped half way', async () => {
    const id = await company();
    await getPool().query(
      `INSERT INTO company_logos (company_id, website_domain, looked_at, outcome)
       VALUES ($1, 'lantern.example', $2, 'looking')`,
      [id, T0],
    );
    await withIcon();
    await lookForLogo({ companyId: id }, { now: later(0.5) });
    expect(web.calls).toEqual([]);
    await lookForLogo({ companyId: id }, { now: later(1) });
    expect(await logoOf(id)).not.toBeNull();
  });

  it('keeps the logo when a later look fails, and replaces it when the site has a new one', async () => {
    const id = await company();
    await withIcon();
    await lookForLogo({ companyId: id }, { now: T0 });
    const first = await logoOf(id);
    web.fail(HOME, 'timeout');
    await lookForLogo({ companyId: id }, { now: later(30) });
    expect(await logoOf(id)).toBe(first);
    await withIcon('#b3261e');
    await lookForLogo({ companyId: id }, { now: later(60) });
    expect(await logoOf(id)).not.toBe(first);
    expect((await open(hashOf(first))).status).toBe(404);
  });

  it('drops the logo of the old domain at once, and looks at the new one', async () => {
    const id = await company();
    await withIcon();
    await lookForLogo({ companyId: id }, { now: T0 });
    await getPool().query(`UPDATE companies SET website_domain = 'wick.example' WHERE id = $1`, [
      id,
    ]);
    expect(await logoOf(id)).toBeNull();
    await lookForLogo({ companyId: id }, { now: later(1) });
    expect(await row(id)).toMatchObject({
      website_domain: 'wick.example',
      outcome: 'no_icon',
      image: null,
    });
  });

  it('does nothing without a domain, or while reading the web is switched off', async () => {
    await lookForLogo({ companyId: await company(null) }, { now: T0 });
    process.env.WEB_RESEARCH_ADAPTER = 'off';
    resetConfig();
    try {
      await lookForLogo({ companyId: await company() }, { now: T0 });
    } finally {
      delete process.env.WEB_RESEARCH_ADAPTER;
      resetConfig();
    }
    expect(web.calls).toEqual([]);
    expect((await getPool().query('SELECT 1 FROM company_logos')).rowCount).toBe(0);
  });
});

describe('who may show a logo', () => {
  it('not a company on hold, until the hold is lifted', async () => {
    const id = await company();
    await withIcon();
    await lookForLogo({ companyId: id }, { now: T0 });
    const hash = hashOf(await logoOf(id));
    await holdCompany(id, { reason: 'identity', by: 'staff:100' });
    expect(await logoOf(id)).toBeNull();
    expect((await open(hash)).status).toBe(404);
    await liftCompanyHold(id, { by: 'staff:100' });
    expect((await open(hash)).status).toBe(200);
  });

  it('not one a user added that nobody has reviewed: its site is not even read', async () => {
    const user = await createTestUser('hiring', 'hiring');
    const id = await company('lantern.example', user);
    await withIcon();
    await lookForLogo({ companyId: id }, { now: T0 });
    expect(web.calls).toEqual([]);
    await getPool().query('UPDATE companies SET reviewed_at = now() WHERE id = $1', [id]);
    await lookForLogo({ companyId: id }, { now: T0 });
    const hash = hashOf(await logoOf(id));
    expect((await open(hash)).status).toBe(200);
    await getPool().query('UPDATE companies SET reviewed_at = NULL WHERE id = $1', [id]);
    expect(await logoOf(id)).toBeNull();
    expect((await open(hash)).status).toBe(404);
  });

  it('gives 404 for an unknown or malformed hash, and an empty map for no companies', async () => {
    expect((await open('0'.repeat(64))).status).toBe(404);
    expect((await open('../secrets')).status).toBe(404);
    expect((await getCompanyLogos([null, undefined])).size).toBe(0);
  });
});

describe('booking looks', () => {
  const sample = {
    name: 'Lantern (fictional)',
    industry: null,
    fundingStage: null,
    sizeBand: null,
    hqLocation: null,
    hasIndiaPresence: null,
    sources: {},
  };
  const onBoard = {
    ...sample,
    board: { provider: 'greenhouse', token: 'lantern' },
    sources: { board: { text: 'Public board' } },
  };

  it('when a company is added or gets another domain, and not otherwise', async () => {
    const { id } = await upsertBoardCompany({ ...onBoard, websiteDomain: 'lantern.example' });
    expect(await jobs()).toEqual([id]);
    await upsertBoardCompany({ ...onBoard, websiteDomain: 'lantern.example' });
    expect(await jobs()).toEqual([id]);
    await upsertBoardCompany({ ...onBoard, websiteDomain: 'wick.example' });
    expect(await jobs()).toEqual([id, id]);
  });

  it('never when a made-up company is added', async () => {
    await upsertSampleCompany({ ...sample, websiteDomain: 'lantern.example' });
    expect(await jobs()).toEqual([]);
  });

  it('after a sync only when one is due', async () => {
    const id = await company();
    await queueCompanyLogo(id, T0);
    await queueCompanyLogo(id, T0);
    expect(await jobs()).toEqual([id]);
    await getPool().query('DELETE FROM jobs');
    await lookForLogo({ companyId: id }, { now: T0 });
    await queueCompanyLogo(id, later(1));
    expect(await jobs()).toEqual([]);
  });

  it('once a day for a few companies, the ones never looked at first', async () => {
    const old = await company();
    await lookForLogo({ companyId: old }, { now: later(-40) });
    const recent = await company();
    await lookForLogo({ companyId: recent }, { now: later(-3) });
    const fresh: number[] = [];
    for (let n = 0; n < 5; n += 1) fresh.push(await company());
    await sweepLogos({ now: T0 });
    expect(await jobs()).toEqual([...fresh, old]);
    for (let n = 0; n < 20; n += 1) await company();
    await getPool().query('DELETE FROM jobs');
    await sweepLogos({ now: T0 });
    expect(await jobs()).toHaveLength(20);
  });
});

describe('a logo for a company that is only a name', () => {
  it('is given when one reviewed company bears the name, and never when two do', async () => {
    const id = await company();
    await withIcon();
    await lookForLogo({ companyId: id }, { now: T0 });
    const name = (n: string, of = id) =>
      getPool().query('UPDATE companies SET name = $2 WHERE id = $1', [of, n]);
    await name('Lantern  Pay');
    expect(await companyLogosByName(['lantern pay', 'lantern', 'other'])).toEqual({
      'lantern pay': await logoOf(id),
    });
    await name('lantern pay', await company('lantern-pay.example'));
    expect(await companyLogosByName(['lantern pay'])).toEqual({});
    expect(await companyLogosByName([])).toEqual({});
  });
});
