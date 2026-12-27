import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { addCompany } from '@/test/roles';
import {
  holdCompany,
  liftCompanyHold,
  listCompaniesOnHold,
  loadCompanyStanding,
  loadCompanyStandings,
} from './index';

const NOW = new Date('2026-12-26T07:00:00Z');
const STAFF = { by: 'staff:100' };

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

const audits = async () =>
  (
    await getPool().query<{ action: string }>(
      `SELECT action FROM audit_logs WHERE action LIKE 'company.%' ORDER BY id`,
    )
  ).rows.map((row) => row.action);

describe('a hold', () => {
  it('stops a company Rolish listed itself, and lifting it gives back what was there', async () => {
    const id = await addCompany('Tidewater Pay (fictional)');
    expect(await loadCompanyStanding(id)).toMatchObject({ isReviewed: true, isOnHold: false });
    await holdCompany(id, { reason: 'identity', ...STAFF }, { now: NOW });
    expect(await loadCompanyStanding(id)).toMatchObject({ isReviewed: false, isOnHold: true });
    expect(await listCompaniesOnHold()).toEqual([
      expect.objectContaining({ id, reason: 'identity', by: 'staff:100', heldAt: NOW }),
    ]);
    await liftCompanyHold(id, STAFF);
    expect(await loadCompanyStanding(id)).toMatchObject({ isReviewed: true, isOnHold: false });
    expect(await listCompaniesOnHold()).toEqual([]);
    expect(await audits()).toEqual(['company.held', 'company.hold_lifted']);
  });

  it('that changes nothing is refused and leaves no line in the audit log', async () => {
    const id = await addCompany('Tidewater Pay (fictional)');
    await expect(liftCompanyHold(id, STAFF)).rejects.toMatchObject({ code: 'conflict' });
    expect(await audits()).toEqual([]);
    await holdCompany(id, { reason: 'misuse', ...STAFF });
    await expect(holdCompany(id, { reason: 'other', ...STAFF })).rejects.toMatchObject({
      code: 'conflict',
    });
    expect(await audits()).toEqual(['company.held']);
  });

  it('needs a known reason and a company', async () => {
    const id = await addCompany('Tidewater Pay (fictional)');
    await expect(holdCompany(id, { reason: 'spite', ...STAFF })).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(holdCompany(id + 999, { reason: 'other', ...STAFF })).rejects.toMatchObject({
      code: 'not_found',
    });
    expect((await loadCompanyStandings([id, id, id + 999])).size).toBe(1);
  });

  it('is stored whole or not at all', async () => {
    const id = await addCompany('Tidewater Pay (fictional)');
    await expect(
      getPool().query('UPDATE companies SET held_at = now() WHERE id = $1', [id]),
    ).rejects.toMatchObject({ constraint: 'companies_hold_complete' });
  });
});
