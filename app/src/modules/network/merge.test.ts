import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { AI_SORTS_PER_DAY, CONNECTION_IMPORTS_PER_DAY } from './constants';
import {
  deleteAllConnections,
  getNetworkOverview,
  importConnections,
  listConnections,
  setConnectionCompany,
  sortRoleGroupsWithAi,
} from './index';

/** Uploading again: one person stays one person, and limits survive "delete all". Fictional people. */

let asha: number;
let llm: FakeLlm;
const HEADER = 'First Name,Last Name,URL,Company,Position,Connected On';
const file = (...lines: string[]) => new TextEncoder().encode([HEADER, ...lines].join('\n'));
const TARA = 'https://www.linkedin.com/in/tara-fictional';
const items = async () => (await listConnections(asha, {})).items;
const code = (work: Promise<unknown>) =>
  work.then(
    () => 'ok',
    (error: { code?: string }) => error.code,
  );

beforeEach(async () => {
  await resetDatabase();
  ({ llm } = useTestPorts());
  asha = await createTestUser('asha');
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('limits and "delete all"', () => {
  it('deleting everything does not give back the day’s uploads', async () => {
    const now = new Date('2026-12-26T06:00:00Z');
    for (let n = 0; n < CONNECTION_IMPORTS_PER_DAY; n += 1) {
      await importConnections(asha, file('Tara,Menon,,,,01 Jan 2024'), { now });
    }
    await deleteAllConnections(asha);
    expect(await code(importConnections(asha, file('Tara,Menon,,,,'), { now }))).toBe(
      'rate_limited',
    );
    // The next day it is allowed again, and yesterday's marks are gone.
    const tomorrow = new Date(now.getTime() + 25 * 3_600_000);
    expect(await code(importConnections(asha, file('Tara,Menon,,,,'), { now: tomorrow }))).toBe(
      'ok',
    );
    const { rows } = await getPool().query('SELECT * FROM connection_usage');
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0] as object).sort()).toEqual(['created_at', 'id', 'kind', 'user_id']);
  });

  it('nor the day’s AI sorts', async () => {
    const upload = () => importConnections(asha, file('Vik,Das,,Fernhill,Wrangler of Pipes,'));
    llm.answer('network.sort_titles', () => ({ groups: [] }));
    await upload();
    for (let n = 0; n < AI_SORTS_PER_DAY; n += 1) await sortRoleGroupsWithAi(asha);
    await deleteAllConnections(asha);
    await upload();
    expect(await code(sortRoleGroupsWithAi(asha))).toBe('rate_limited');
    expect(llm.requests).toHaveLength(AI_SORTS_PER_DAY);
  });
});

describe('the same person in a later file', () => {
  it('is one person when they gain, change or lose a profile address', async () => {
    await importConnections(asha, file('Tara,Menon,,,,01 Jan 2024'));
    const [first] = await items();
    await importConnections(asha, file(`Tara,Menon,${TARA},,,01 Jan 2024`));
    await importConnections(asha, file(`tara,MENON,${TARA}-2,,,01 Jan 2024`));
    await importConnections(asha, file('Tara,Menon,,,,01 Jan 2024'));
    const after = await items();
    expect(after.map((item) => item.id)).toEqual([first?.id]);
    expect(after[0]).toMatchObject({ profileUrl: `${TARA}-2`, isInLatestExport: true });
  });

  it('is not guessed when two people share a name and date, or there is no date', async () => {
    await importConnections(
      asha,
      file(`Tara,Menon,${TARA},,,01 Jan 2024`, `Tara,Menon,${TARA}-b,,,01 Jan 2024`),
    );
    await importConnections(asha, file(`Tara,Menon,${TARA}-c,,,01 Jan 2024`));
    expect(await items()).toHaveLength(3);
    await deleteAllConnections(asha);
    await importConnections(asha, file('Tara,Menon,,,,'));
    await importConnections(asha, file(`Tara,Menon,${TARA},,,`));
    expect(await items()).toHaveLength(2);
  });

  it('does not take the row of someone else who is in the new file', async () => {
    await importConnections(asha, file(`Tara,Menon,${TARA},,,01 Jan 2024`));
    await importConnections(
      asha,
      file(`Tara,Menon,${TARA}-b,,,01 Jan 2024`, `Tara,Menon,${TARA},,,01 Jan 2024`),
    );
    expect((await items()).map((item) => item.profileUrl).sort()).toEqual([TARA, `${TARA}-b`]);
  });

  it('loses a role group the AI chose for a title they no longer have', async () => {
    await importConnections(asha, file(`Vik,Das,${TARA},Fernhill,Wrangler of Pipes,`));
    llm.answer('network.sort_titles', () => ({ groups: [{ n: 1, group: 'engineering' }] }));
    await sortRoleGroupsWithAi(asha);
    await importConnections(asha, file(`Vik,Das,${TARA},Fernhill,Wrangler of Pipes,`));
    expect((await items())[0]).toMatchObject({ roleGroup: 'engineering', roleGroupSource: 'ai' });
    await importConnections(asha, file(`Vik,Das,${TARA},Fernhill,Product Manager,`));
    expect((await items())[0]).toMatchObject({ roleGroup: 'product', roleGroupSource: 'rules' });
  });

  it('keeps no company when the candidate cleared it', async () => {
    const upload = () => importConnections(asha, file(`Vik,Das,${TARA},Fernhill,Buyer,`));
    await upload();
    await setConnectionCompany(asha, [(await items())[0]?.id], null);
    await upload();
    expect((await items())[0]).toMatchObject({ companyName: null, companySource: null });
    expect((await getNetworkOverview(asha)).withoutCompany).toBe(1);
    await setConnectionCompany(asha, [(await items())[0]?.id], 'Tidewater');
    expect((await items())[0]).toMatchObject({ companyName: 'Tidewater' });
  });
});

describe('the most connections kept', () => {
  it('does not refuse a full file because of people who are no longer in the export', async () => {
    const people = (prefix: string) =>
      file(...Array.from({ length: 16_000 }, (_, n) => `${prefix}${n},Fictional,,,,`));
    await importConnections(asha, people('A'));
    const summary = await importConnections(asha, people('B'));
    expect(summary).toMatchObject({ added: 16_000, missing: 16_000 });
    // There is still an end to it.
    await importConnections(asha, people('C'));
    expect(await code(importConnections(asha, people('D')))).toBe('validation');
  }, 60_000);
});
