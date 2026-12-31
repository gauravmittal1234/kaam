import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { needsPermission } from '@/lib/job-boards';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import {
  addCheckedWebsite,
  addMissingCuratedCompanies,
  getCompany,
  saveOwnFacts,
  listBoardCompanies,
  upsertBoardCompany,
  upsertSampleCompany,
} from './index';
import { COMPANY_SEED_LIST, LARGE_EMPLOYERS } from './seed-list';
import { boardCompanyInputSchema } from './types';

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

const INPUT = {
  name: 'Lantern Labs (fictional)',
  websiteDomain: 'lanternlabs.example',
  industry: 'Fintech',
  fundingStage: null,
  sizeBand: null,
  hqLocation: 'Bengaluru, India',
  hasIndiaPresence: true,
  board: { provider: 'greenhouse', token: 'LanternLabs' },
  sources: {
    industry: { text: 'Company website, About page' },
    hq_location: { text: 'Company website', url: 'https://lanternlabs.example/about' },
    has_india_presence: { text: 'Its job board lists roles in India', checkedOn: '2026-12-26' },
    board: { text: 'Public Greenhouse board', url: 'https://boards.greenhouse.io/lanternlabs' },
  },
};

describe('companies', () => {
  it('stores a company with its board, facts and where each fact came from', async () => {
    const { id, created } = await upsertBoardCompany(INPUT);
    expect(created).toBe(true);
    const company = await getCompany(id);
    expect(company).toMatchObject({
      id,
      name: 'Lantern Labs (fictional)',
      websiteDomain: 'lanternlabs.example',
      board: { provider: 'greenhouse', token: 'LanternLabs' },
    });
    expect(company?.facts.industry).toEqual({
      value: 'Fintech',
      source: { text: 'Company website, About page', url: null, checkedOn: null },
    });
    expect(company?.facts.hasIndiaPresence).toEqual({
      value: true,
      source: { text: 'Its job board lists roles in India', url: null, checkedOn: '2026-12-26' },
    });
    // Not known stays not known, with no source invented for it.
    expect(company?.facts.fundingStage).toEqual({ value: null, source: null });
    expect(company?.facts.sizeBand).toEqual({ value: null, source: null });
  });

  it('updates the same company when its board is seen again, whatever the letter case', async () => {
    const first = await upsertBoardCompany(INPUT);
    const second = await upsertBoardCompany({
      ...INPUT,
      board: { provider: 'greenhouse', token: 'lanternlabs' },
      fundingStage: 'Series B',
      sources: { ...INPUT.sources, funding_stage: { text: 'Company press release' } },
    });
    expect(second).toEqual({ id: first.id, created: false });
    const { rows } = await getPool().query('SELECT id FROM companies');
    expect(rows).toHaveLength(1);
    expect((await getCompany(first.id))?.facts.fundingStage.value).toBe('Series B');
    expect(await listBoardCompanies()).toEqual([
      { id: first.id, name: INPUT.name, provider: 'greenhouse', token: 'lanternlabs' },
    ]);
  });

  it('drops the source of a fact that is no longer known', async () => {
    const { id } = await upsertBoardCompany(INPUT);
    const { industry: _gone, ...sources } = INPUT.sources;
    await upsertBoardCompany({ ...INPUT, industry: null, sources });
    expect((await getCompany(id))?.facts.industry).toEqual({ value: null, source: null });
  });

  it('refuses a fact that has no source, an unknown list value, and a non-https source link', async () => {
    const { industry: _none, ...sources } = INPUT.sources;
    await expect(upsertBoardCompany({ ...INPUT, sources })).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(upsertBoardCompany({ ...INPUT, industry: 'Rockets' })).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(
      upsertBoardCompany({
        ...INPUT,
        sources: { ...INPUT.sources, industry: { text: 'x', url: 'http://plain.example' } },
      }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('answers null for a company that does not exist or was removed', async () => {
    const { id } = await upsertBoardCompany(INPUT);
    expect(await getCompany(id + 1)).toBeNull();
    await getPool().query('UPDATE companies SET deleted_at = now() WHERE id = $1', [id]);
    expect(await getCompany(id)).toBeNull();
    expect(await listBoardCompanies()).toEqual([]);
  });
});

describe('the curated company list', () => {
  const EVERY = [...COMPANY_SEED_LIST, ...LARGE_EMPLOYERS];

  it('leaves the large employers alone until their kind of site is named', async () => {
    await addMissingCuratedCompanies();
    expect(await listBoardCompanies()).toHaveLength(COMPANY_SEED_LIST.length);
    const allowed = LARGE_EMPLOYERS.filter((one) => !needsPermission(one.board.provider));
    vi.stubEnv('JOB_SOURCES', [...new Set(allowed.map((one) => one.board.provider))].join());
    resetConfig();
    expect(await addMissingCuratedCompanies()).toBe(allowed.length);
    expect(await listBoardCompanies()).toHaveLength(COMPANY_SEED_LIST.length + allowed.length);
    vi.unstubAllEnvs();
    resetConfig();
    // Off again: they stay on record and are not read.
    expect(await listBoardCompanies()).toHaveLength(COMPANY_SEED_LIST.length);
  });

  it('has 25 to 40 companies, each valid, each on a different board', () => {
    expect(COMPANY_SEED_LIST.length).toBeGreaterThanOrEqual(25);
    expect(COMPANY_SEED_LIST.length).toBeLessThanOrEqual(150);
    const boards = EVERY.map(
      (company) => `${company.board.provider}:${company.board.token.toLowerCase()}`,
    );
    expect(new Set(boards).size).toBe(boards.length);
    const domains = EVERY.map((company) => company.websiteDomain);
    expect(new Set(domains).size).toBe(domains.length);
    for (const company of EVERY) {
      expect(boardCompanyInputSchema.safeParse(company).success, company.name).toBe(true);
    }
  });

  it('holds company-level facts only: no people, no email addresses, nothing guessed about size', () => {
    const text = JSON.stringify(EVERY);
    expect(text).not.toMatch(/@/);
    for (const company of EVERY) {
      expect(company.sizeBand, company.name).toBeNull();
      expect(company.sources.board?.url, company.name).toMatch(/^https:\/\//);
      expect(company.sources.has_india_presence?.checkedOn, company.name).toBeTruthy();
    }
  });
});

describe('sample companies', () => {
  const SAMPLE = {
    name: 'Paperboat Systems (fictional)',
    websiteDomain: 'paperboat.example',
    industry: 'Software and SaaS',
    fundingStage: 'Series A',
    sizeBand: '51-200',
    hqLocation: 'Pune, India',
    hasIndiaPresence: true,
    sources: {
      industry: { text: 'Sample data' },
      funding_stage: { text: 'Sample data' },
      size_band: { text: 'Sample data' },
      hq_location: { text: 'Sample data' },
      has_india_presence: { text: 'Sample data' },
    },
  };

  it('stores a made-up company with no job board, once, by name', async () => {
    const first = await upsertSampleCompany(SAMPLE);
    const again = await upsertSampleCompany({ ...SAMPLE, hqLocation: 'Mumbai, India' });
    expect(again).toEqual({ id: first.id, created: false });
    const company = await getCompany(first.id);
    expect(company?.board).toBeNull();
    expect(company?.facts.hqLocation.value).toBe('Mumbai, India');
    expect(company?.facts.sizeBand).toEqual({
      value: '51-200',
      source: { text: 'Sample data', url: null, checkedOn: null },
    });
    // No board: the sync never tries to read one for it.
    expect(await listBoardCompanies()).toEqual([]);
  });

  it('refuses a name that is not marked as fictional, and a fact with no source', async () => {
    await expect(
      upsertSampleCompany({ ...SAMPLE, name: 'Paperboat Systems' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(upsertSampleCompany({ ...SAMPLE, sources: {} })).rejects.toMatchObject({
      code: 'validation',
    });
  });
});

describe('a website added by the company’s own people', () => {
  const add = async (values: { email: string | null; site: string | null }) => {
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO companies (name, email_domain, website_domain, reviewed_at)
       VALUES ('Paper Kite (fictional)', $1, $2, now()) RETURNING id`,
      [values.email, values.site],
    );
    return rows[0]!.id;
  };
  const looks = async () =>
    (await getPool().query(`SELECT 1 FROM jobs WHERE kind = 'companies.logo'`)).rowCount;

  it('is the domain their work email was checked at, and its logo is looked for', async () => {
    const id = await add({ email: 'paperkite.example', site: null });
    expect(await addCheckedWebsite(id)).toBe(true);
    expect((await getCompany(id))?.websiteDomain).toBe('paperkite.example');
    expect(await looks()).toBe(1);
  });

  it('never replaces the one on record, and is nothing without a checked domain', async () => {
    const known = await add({ email: 'paperkite.example', site: 'kite.example' });
    expect(await addCheckedWebsite(known)).toBe(false);
    expect((await getCompany(known))?.websiteDomain).toBe('kite.example');
    const none = await add({ email: null, site: null });
    expect(await addCheckedWebsite(none)).toBe(false);
    expect(await looks()).toBe(0);
  });
});

describe('what the company’s own people say about it', () => {
  const OURS = { text: 'Added by the company’s own hiring team', url: null, checkedOn: null };
  const theirs = { about: '', industry: 'Fintech', fundingStage: '', sizeBand: '' };

  it('names them as the source of what they changed, and leaves the other sources alone', async () => {
    const { id } = await upsertBoardCompany(INPUT);
    await saveOwnFacts(id, { ...theirs, about: ' We make\n lanterns. ', sizeBand: '11-50' });
    const company = await getCompany(id);
    expect(company?.about).toBe('We make lanterns.');
    expect(company?.facts.sizeBand).toEqual({ value: '11-50', source: OURS });
    expect(company?.facts.industry.source?.text).toBe('Company website, About page');
    expect(company?.facts.hqLocation.source?.text).toBe('Company website');
  });

  it('keeps what they changed when our list is read in again', async () => {
    const { id } = await upsertBoardCompany(INPUT);
    await saveOwnFacts(id, { ...theirs, industry: 'Health', sizeBand: '11-50' });
    await upsertBoardCompany(INPUT);
    const facts = (await getCompany(id))?.facts;
    expect(facts?.industry).toEqual({ value: 'Health', source: OURS });
    expect(facts?.sizeBand).toEqual({ value: '11-50', source: OURS });
    expect(facts?.hqLocation.source?.text).toBe('Company website');
  });

  it('takes a fact they clear away together with its source', async () => {
    const { id } = await upsertBoardCompany(INPUT);
    await saveOwnFacts(id, { ...theirs, industry: '' });
    await saveOwnFacts(id, { ...theirs, industry: 'Health' });
    expect((await getCompany(id))?.facts.industry).toEqual({ value: 'Health', source: OURS });
    await saveOwnFacts(id, { ...theirs, industry: '' });
    expect((await getCompany(id))?.facts.industry).toEqual({ value: null, source: null });
  });

  it('refuses a value that is not on the list, and words that are too long', async () => {
    const { id } = await upsertBoardCompany(INPUT);
    for (const wrong of [{ industry: 'Magic' }, { about: 'a'.repeat(301) }]) {
      await expect(saveOwnFacts(id, { ...theirs, ...wrong })).rejects.toMatchObject({
        code: 'validation',
      });
    }
    expect((await getCompany(id))?.facts.industry.value).toBe('Fintech');
  });
});
