import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { getKnownFacts, KNOWN_FACTS_MAX_AGE_DAYS } from './known-facts';

const COMPANY = { name: 'Tidewater Pay (fictional)', websiteDomain: 'tidewater.example' };
const NOW = new Date('2026-12-27T10:00:00Z');
const source = (n: number, change: Record<string, string> = {}) => ({
  url: `https://news.example/${n}`,
  title: `Story ${n}`,
  quote: `Story ${n}: Tidewater Pay opened payments for exporters in Surat.`,
  ...change,
});

async function brief(
  sources: unknown,
  options: { key?: string; daysAgo?: number; status?: string } = {},
) {
  const { key = 'tidewater pay|tidewater.example', daysAgo = 1, status = 'ready' } = options;
  await getPool().query(
    `INSERT INTO company_briefs (company_key, company_name, status, content, sources, researched_at)
     VALUES ($1, 'Tidewater Pay', $2, '{}', $3, $4)`,
    [key, status, JSON.stringify(sources), new Date(NOW.getTime() - daysAgo * 86_400_000)],
  );
}

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

describe('what is already known about a company', () => {
  it('returns the words of the pages found for an earlier preparation', async () => {
    await brief([source(1)]);
    expect(await getKnownFacts(COMPANY, NOW)).toEqual([
      { ...source(1), foundAt: new Date('2026-12-26T10:00:00Z') },
    ]);
  });

  it('leaves out headings, and links that are not https', async () => {
    await brief([source(1, { quote: 'About us' }), source(2, { url: 'http://news.example/2' })]);
    expect(await getKnownFacts(COMPANY, NOW)).toEqual([]);
  });

  it('uses the newest finished one, and none that is too old, failed or about another company', async () => {
    await brief([source(1)], { daysAgo: KNOWN_FACTS_MAX_AGE_DAYS + 1 });
    await brief([source(2)], { status: 'failed' });
    await brief([source(3)], { key: 'tidewater pay|other.example' });
    expect(await getKnownFacts(COMPANY, NOW)).toEqual([]);
    await brief([source(4)], { daysAgo: 9 });
    await brief([source(5)], { daysAgo: 2 });
    expect((await getKnownFacts(COMPANY, NOW)).map((fact) => fact.title)).toEqual(['Story 5']);
  });

  it('is empty when what is stored is not in the expected shape', async () => {
    await brief([{ link: 'x' }]);
    expect(await getKnownFacts(COMPANY, NOW)).toEqual([]);
  });
});
