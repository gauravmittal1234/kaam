import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  deleteAllConnections,
  deleteConnection,
  getNetworkOverview,
  importConnections,
  listConnections,
  listConnectionsAtCompany,
  recordLinkedInOpened,
  setConnectionCompany,
  setConnectionRoleGroup,
  sortRoleGroupsWithAi,
} from './index';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(path.resolve(process.cwd(), 'src/test/fixtures', name)));
const OLD = fixture('connections-old-format.csv');
const NEW = fixture('connections-new-format.csv');
const csv = (lines: string[]) => new TextEncoder().encode(lines.join('\n'));

let asha: number;
let ben: number;
let tidewater: number;
let llm: FakeLlm;

async function addCompany(name: string): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    'INSERT INTO companies (name) VALUES ($1) RETURNING id',
    [name],
  );
  return (rows[0] as { id: number }).id;
}
const idOf = async (userId: number, firstName: string): Promise<number> => {
  const { rows } = await getPool().query<{ id: number }>(
    'SELECT id FROM connections WHERE user_id = $1 AND first_name = $2',
    [userId, firstName],
  );
  return (rows[0] as { id: number }).id;
};
const names = async (userId: number, filter = {}) =>
  (await listConnections(userId, filter)).items.map((item) => item.name);
const rejection = async (work: Promise<unknown>) => {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; message: string };
  }
  throw new Error('did not throw');
};

beforeEach(async () => {
  await resetDatabase();
  ({ llm } = useTestPorts());
  asha = await createTestUser('asha');
  ben = await createTestUser('ben');
  tidewater = await addCompany('Tidewater Pay (fictional)');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('importing a connections file', () => {
  it('stores each person once, with what the file holds and nothing else', async () => {
    const summary = await importConnections(asha, OLD);
    expect(summary).toEqual({
      format: 'with_company',
      total: 6,
      added: 6,
      updated: 0,
      missing: 0,
      skipped: 0,
    });
    const { rows } = await getPool().query('SELECT * FROM connections ORDER BY id');
    expect(rows).toHaveLength(6);
    expect(rows[0]).toMatchObject({
      user_id: asha,
      first_name: 'Farah',
      last_name: 'Qureshi',
      profile_url: 'https://www.linkedin.com/in/farah-qureshi-fictional',
      company_name: 'Tidewater Pay (fictional)',
      company_key: 'tidewater pay',
      company_source: 'file',
      position: 'Senior Recruiter',
      role_group: 'recruiting',
      role_group_source: 'rules',
      is_in_latest_export: true,
    });
    // No address from the file is anywhere in the database.
    expect(JSON.stringify(rows)).not.toMatch(/@|example\.org/);
    // The file is not kept.
    const columns = await getPool().query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name IN ('connections', 'connection_imports')`,
    );
    expect(columns.rows.map((row) => row.column_name).join(' ')).not.toMatch(
      /\b(email|file|raw|storage|content)|bytes\b/,
    );
  });

  it('puts the people at the companies named first before everyone else, and hides nobody', async () => {
    await importConnections(asha, OLD);
    const plain = (await listConnections(asha, {})).items;
    const last = plain.findLast((item) => item.companyKey !== null)!;
    const { items, total } = await listConnections(asha, { firstKeys: [last.companyKey!] });
    expect(total).toBe(6);
    expect(plain[0]!.companyKey).not.toBe(last.companyKey);
    expect(items[0]!.companyKey).toBe(last.companyKey);
    expect(items.map((item) => item.id).sort()).toEqual(plain.map((item) => item.id).sort());
  });

  it('merges a second upload by profile address instead of adding people twice', async () => {
    await importConnections(asha, OLD);
    const again = await importConnections(asha, OLD);
    expect(again).toMatchObject({ total: 6, added: 0, updated: 6, missing: 0 });
    expect((await getNetworkOverview(asha)).total).toBe(6);
  });

  it('marks people absent from a newer file, and keeps what an older file said about the rest', async () => {
    await importConnections(asha, OLD);
    const summary = await importConnections(asha, NEW);
    expect(summary).toEqual({
      format: 'names_only',
      total: 3,
      added: 1,
      updated: 2,
      missing: 4,
      skipped: 0,
    });
    const overview = await getNetworkOverview(asha);
    expect(overview.total).toBe(7);
    expect(overview.notInLatestExport).toBe(4);
    expect(overview.lastImport?.format).toBe('names_only');
    const all = (await listConnections(asha, {})).items;
    const farah = all.find((item) => item.firstName === 'Farah');
    // The newer file has no company; the one from the older file is not thrown away.
    expect(farah).toMatchObject({
      companyName: 'Tidewater Pay (fictional)',
      isInLatestExport: true,
    });
    expect(all.find((item) => item.firstName === 'Meera')?.isInLatestExport).toBe(false);
    expect(all.find((item) => item.firstName === 'Tara')).toMatchObject({
      companyName: null,
      position: null,
      roleGroup: 'other',
    });
    // Back in a later file: no longer marked.
    await importConnections(asha, OLD);
    expect((await getNetworkOverview(asha)).notInLatestExport).toBe(1);
  });

  it('keeps one candidate’s connections apart from another’s', async () => {
    await importConnections(asha, OLD);
    await importConnections(ben, NEW);
    expect((await getNetworkOverview(asha)).total).toBe(6);
    expect((await getNetworkOverview(ben)).total).toBe(3);
    expect(await names(ben)).toEqual(['Dev Malhotra', 'Tara Menon', 'Farah Qureshi']);
  });

  it('refuses a hiring account and an unknown user', async () => {
    const hiring = await createTestUser('hira', 'hiring');
    expect((await rejection(importConnections(hiring, OLD))).code).toBe('forbidden');
    expect((await rejection(importConnections(99_999, OLD))).code).toBe('forbidden');
    expect((await rejection(getNetworkOverview(hiring))).code).toBe('forbidden');
    expect((await rejection(listConnections(hiring, {}))).code).toBe('forbidden');
    expect((await rejection(listConnectionsAtCompany(hiring, tidewater))).code).toBe('forbidden');
  });

  it('limits uploads per day', async () => {
    for (let i = 0; i < 10; i++) await importConnections(asha, NEW);
    expect((await rejection(importConnections(asha, NEW))).code).toBe('rate_limited');
    // Another candidate is not affected.
    await importConnections(ben, NEW);
  });
});

describe('reading connections', () => {
  beforeEach(async () => {
    await importConnections(asha, OLD);
  });

  it('groups by company and says which groups are a company on Rolish', async () => {
    const overview = await getNetworkOverview(asha);
    expect(overview.companies).toEqual([
      {
        key: 'tidewater pay',
        name: 'Tidewater Pay (fictional)',
        count: 2,
        rolishCompanyId: tidewater,
      },
      {
        key: 'harbourline freight',
        name: 'Harbourline Freight Pvt. Ltd.',
        count: 1,
        rolishCompanyId: null,
      },
      {
        key: 'hyperlink https rolish example click',
        name: '=HYPERLINK("https://rolish.example","Click")',
        count: 1,
        rolishCompanyId: null,
      },
      { key: 'quill and lantern', name: 'Quill & Lantern, Inc.', count: 1, rolishCompanyId: null },
    ]);
    expect(overview.withoutCompany).toBe(1);
    expect(overview.years).toEqual([2024, 2023, 2022, 2021, 2020, 2019]);
  });

  it('filters by company, role group and year, and searches by name', async () => {
    expect(await names(asha, { companyKey: 'tidewater pay' })).toEqual([
      'Dev Malhotra',
      'Farah Qureshi',
    ]);
    expect(await names(asha, { roleGroup: 'leadership' })).toEqual(['Kabir Sen']);
    expect(await names(asha, { year: 2023 })).toEqual(['Meera Pillai']);
    expect(await names(asha, { noCompany: true })).toEqual(['Ila Bose']);
    expect(await names(asha, { q: 'mal' })).toEqual(['Dev Malhotra']);
    expect(await names(asha, { q: 'farah q' })).toEqual(['Farah Qureshi']);
    // Search text is text, not a pattern.
    expect(await names(asha, { q: '%' })).toEqual([]);
    expect(await names(asha, { q: '_' })).toEqual([]);
  });

  it('pages a long list', async () => {
    const rows = Array.from({ length: 120 }, (_, n) => `P${String(n).padStart(3, '0')},Zed`);
    await importConnections(ben, csv(['First Name,Last Name', ...rows]));
    const first = await listConnections(ben, {});
    expect(first).toMatchObject({ total: 120, page: 1, pageSize: 50 });
    expect(first.items).toHaveLength(50);
    const third = await listConnections(ben, { page: 3 });
    expect(third.items).toHaveLength(20);
    expect(third.items[0]?.firstName).toBe('P100');
  });

  it('lists the people the caller knows at a company on Rolish, and only the caller’s', async () => {
    const known = await listConnectionsAtCompany(asha, tidewater);
    expect(known).toMatchObject({ companyName: 'Tidewater Pay (fictional)', total: 2 });
    expect(known.people.map((person) => person.name)).toEqual(['Dev Malhotra', 'Farah Qureshi']);
    expect(await listConnectionsAtCompany(ben, tidewater)).toMatchObject({ total: 0, people: [] });
    expect(await listConnectionsAtCompany(asha, 99_999)).toMatchObject({ total: 0, people: [] });
  });

  it('links nobody when two companies on Rolish share the name', async () => {
    await addCompany('Tidewater Pay Pvt Ltd');
    expect((await listConnectionsAtCompany(asha, tidewater)).total).toBe(0);
    expect((await getNetworkOverview(asha)).companies[0]?.rolishCompanyId).toBeNull();
  });
});

describe('changing connections', () => {
  beforeEach(async () => {
    await importConnections(asha, NEW);
    await importConnections(ben, NEW);
  });

  it('sets a company by hand, for one or for several, and keeps it across uploads', async () => {
    const [farah, dev] = [await idOf(asha, 'Farah'), await idOf(asha, 'Dev')];
    expect(await setConnectionCompany(asha, [farah, dev], '  Tidewater Pay ')).toEqual({
      updated: 2,
    });
    expect((await listConnectionsAtCompany(asha, tidewater)).total).toBe(2);
    const item = (await listConnections(asha, { companyKey: 'tidewater pay' })).items[0];
    expect(item).toMatchObject({ companyName: 'Tidewater Pay', companySource: 'candidate' });
    // A later file with a different company does not overwrite what the candidate typed.
    await importConnections(asha, OLD);
    const after = (await listConnections(asha, { q: 'farah' })).items[0];
    expect(after).toMatchObject({ companyName: 'Tidewater Pay', companySource: 'candidate' });
    // Clearing it by hand.
    await setConnectionCompany(asha, [farah], null);
    expect((await listConnections(asha, { q: 'farah' })).items[0]?.companyName).toBeNull();
  });

  it('refuses a company change that names another candidate’s connection, and changes nothing', async () => {
    const mine = await idOf(asha, 'Farah');
    const theirs = await idOf(ben, 'Farah');
    const error = await rejection(setConnectionCompany(asha, [mine, theirs], 'Tidewater Pay'));
    expect(error.code).toBe('not_found');
    const { rows } = await getPool().query('SELECT company_name FROM connections');
    expect(rows.every((row) => row.company_name === null)).toBe(true);
  });

  it('validates the company name and the number of rows', async () => {
    const mine = await idOf(asha, 'Farah');
    expect((await rejection(setConnectionCompany(asha, [mine], 'x'.repeat(201)))).code).toBe(
      'validation',
    );
    expect((await rejection(setConnectionCompany(asha, [mine], '...'))).code).toBe('validation');
    expect((await rejection(setConnectionCompany(asha, [], 'Acme'))).code).toBe('validation');
    const many = Array.from({ length: 201 }, (_, n) => n + 1);
    expect((await rejection(setConnectionCompany(asha, many, 'Acme'))).code).toBe('validation');
  });

  it('sets a role group by hand, only on the caller’s own connection', async () => {
    const mine = await idOf(asha, 'Tara');
    await setConnectionRoleGroup(asha, mine, 'design');
    expect((await listConnections(asha, { roleGroup: 'design' })).items[0]).toMatchObject({
      name: 'Tara Menon',
      roleGroupSource: 'candidate',
    });
    expect((await rejection(setConnectionRoleGroup(ben, mine, 'design'))).code).toBe('not_found');
    expect((await rejection(setConnectionRoleGroup(asha, mine, 'astronaut' as never))).code).toBe(
      'validation',
    );
  });

  it('really deletes one connection, and only the caller’s own', async () => {
    const mine = await idOf(asha, 'Tara');
    expect((await rejection(deleteConnection(ben, mine))).code).toBe('not_found');
    await deleteConnection(asha, mine);
    const { rows } = await getPool().query('SELECT id FROM connections WHERE id = $1', [mine]);
    expect(rows).toEqual([]);
    expect((await getNetworkOverview(ben)).total).toBe(3);
  });

  it('really deletes all of the caller’s connections and upload records, and nobody else’s', async () => {
    expect(await deleteAllConnections(asha)).toEqual({ deleted: 3 });
    for (const table of ['connections', 'connection_imports', 'connection_sort_runs']) {
      const { rows } = await getPool().query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [asha]);
      expect(rows, table).toEqual([]);
    }
    expect((await getNetworkOverview(asha)).lastImport).toBeNull();
    expect((await getNetworkOverview(ben)).total).toBe(3);
  });

  it('records only the time LinkedIn was opened, on the caller’s own connection', async () => {
    const mine = await idOf(asha, 'Tara');
    const at = new Date('2026-12-26T09:00:00Z');
    expect((await rejection(recordLinkedInOpened(ben, mine, { now: at }))).code).toBe('not_found');
    await recordLinkedInOpened(asha, mine, { now: at });
    expect((await listConnections(asha, { q: 'tara' })).items[0]?.linkedinOpenedAt).toEqual(at);
  });
});

describe('optional AI sorting of position titles', () => {
  const FILE = csv([
    'First Name,Last Name,URL,Company,Position,Connected On',
    'Uma,Rao,https://www.linkedin.com/in/uma-rao-fictional,Fernhill Labs,Chief of Staff to the Shredder,01 Jan 2020',
    'Vik,Das,https://www.linkedin.com/in/vik-das-fictional,Fernhill Labs,Wrangler of Pipelines,01 Jan 2020',
    'Wim,Roy,https://www.linkedin.com/in/wim-roy-fictional,Fernhill Labs,Wrangler of Pipelines,01 Jan 2020',
    'Xan,Paul,https://www.linkedin.com/in/xan-paul-fictional,Fernhill Labs,Product Manager,01 Jan 2020',
    'Yash,Jain,https://www.linkedin.com/in/yash-jain-fictional,Fernhill Labs,Keeper of Bees,01 Jan 2020',
  ]);

  it('sends the AI only titles the rules could not place: no names, addresses or companies', async () => {
    await importConnections(asha, FILE);
    await setConnectionRoleGroup(asha, await idOf(asha, 'Yash'), 'other');
    let seen = '';
    llm.answer('network.sort_titles', (request) => {
      seen = JSON.stringify(request);
      return { groups: [{ n: 1, group: 'engineering' }] };
    });
    expect(await sortRoleGroupsWithAi(asha)).toEqual({ sorted: 2 });
    expect(seen).toContain('Wrangler of Pipelines');
    // Placed by the rules, or set by hand: not sent.
    expect(seen).not.toContain('Product Manager');
    expect(seen).not.toContain('Chief of Staff');
    expect(seen).not.toContain('Keeper of Bees');
    expect(seen).not.toMatch(/Uma|Rao|Vik|Das|Wim|Roy|linkedin|Fernhill/);
    const sorted = (await listConnections(asha, { roleGroup: 'engineering' })).items;
    expect(sorted.map((item) => [item.name, item.roleGroupSource])).toEqual([
      ['Vik Das', 'ai'],
      ['Wim Roy', 'ai'],
    ]);
  });

  it('ignores an answer that does not fit, and one that names a title it was not given', async () => {
    await importConnections(asha, FILE);
    llm.answer('network.sort_titles', () => ({ groups: [{ n: 7, group: 'engineering' }] }));
    expect(await sortRoleGroupsWithAi(asha)).toEqual({ sorted: 0 });
    llm.answer('network.sort_titles', () => ({ groups: [{ n: 1, group: 'wizard' }] }));
    expect((await rejection(sortRoleGroupsWithAi(asha))).code).toBe('validation');
    expect((await listConnections(asha, { roleGroup: 'engineering' })).total).toBe(0);
  });

  it('does not call the AI when there is nothing to sort, and holds a daily limit', async () => {
    await importConnections(asha, NEW);
    expect(await sortRoleGroupsWithAi(asha)).toEqual({ sorted: 0 });
    expect(llm.requests).toHaveLength(0);
    await importConnections(asha, FILE);
    llm.answer('network.sort_titles', () => ({ groups: [] }));
    for (let i = 0; i < 5; i++) await sortRoleGroupsWithAi(asha);
    expect((await rejection(sortRoleGroupsWithAi(asha))).code).toBe('rate_limited');
  });
});
