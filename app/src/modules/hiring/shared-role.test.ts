import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { holdCompany } from '@/modules/companies';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addVerifiedHiringUser, type VerifiedHiring } from '@/test/hiring';
import { useTestPorts } from '@/test/ports';
import { postRole, setRoleOpen } from './roles';
import { getSharedRole } from './shared-role';

const NOW = new Date('2026-12-29T10:00:00Z');
let meera: VerifiedHiring;
let roleId: number;

const review = (isReviewed: boolean) =>
  getPool().query('UPDATE companies SET reviewed_at = $2 WHERE id = $1', [
    meera.companyId,
    isReviewed ? NOW : null,
  ]);

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  meera = await addVerifiedHiringUser('meera', 'meera@harbourline.example', {
    companyName: 'Harbourline (fictional)',
  });
  ({ roleId } = await postRole(
    meera.actor,
    {
      title: 'Data Engineer',
      workMode: 'hybrid',
      location: 'Pune',
      description: 'A made-up role with enough words to be accepted here.',
      skills: [],
      experienceMinYears: null,
      experienceMaxYears: null,
      payMinInr: 3_000_000,
      payMaxInr: 4_500_000,
      applyMethod: 'kaam',
      applyLink: null,
    },
    { now: NOW },
  ));
  await review(true);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a role behind a shared link', () => {
  it('says what was published', async () => {
    expect(await getSharedRole(roleId)).toEqual({
      roleId,
      title: 'Data Engineer',
      companyId: meera.companyId,
      companyName: 'Harbourline (fictional)',
      place: 'Pune',
      work: 'Full time · Hybrid',
      pay: '₹30 to 45 lakh a year',
      description: 'A made-up role with enough words to be accepted here.',
      skills: [],
      experience: null,
      isOnRolish: true,
    });
  });

  it('is nothing while the company waits for review, or is on hold', async () => {
    await review(false);
    expect(await getSharedRole(roleId)).toBeNull();
    await review(true);
    await holdCompany(meera.companyId, { reason: 'misuse', by: 'staff:100' }, { now: NOW });
    expect(await getSharedRole(roleId)).toBeNull();
  });

  it('is nothing once closed, and for a number with no role', async () => {
    await setRoleOpen(meera.actor, roleId, false, { now: NOW });
    expect(await getSharedRole(roleId)).toBeNull();
    expect(await getSharedRole(roleId + 999)).toBeNull();
  });

  it('is nothing for a role that was not posted here', async () => {
    await getPool().query(`UPDATE roles SET provider = 'manual' WHERE id = $1`, [roleId]);
    expect(await getSharedRole(roleId)).toBeNull();
  });
});
