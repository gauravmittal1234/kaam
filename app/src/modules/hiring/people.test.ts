import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { holdCompany, liftCompanyHold } from '@/modules/companies';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import {
  addHiringUser,
  addVerifiedHiringUser,
  captureNotices,
  codeIn,
  loadUser,
} from '@/test/hiring';
import { listCompaniesToReview } from './review';
import {
  confirmWorkEmailCode,
  letPersonBack,
  listCompanyPeople,
  markCompanyReviewed,
  removeCompanyPerson,
  requestWorkEmailCode,
} from './verify';

/** What staff can do to one person, and that a decision which changes nothing leaves no trace. */

const BY = { by: 'staff:100' };
const NAME = { companyName: 'Harbourline (fictional)' };

beforeEach(() => resetDatabase());
afterEach(() => resetPorts());
afterAll(() => closeDb());

const audits = async (like: string) =>
  (
    await getPool().query<{ action: string }>(
      'SELECT action FROM audit_logs WHERE action LIKE $1 ORDER BY id',
      [like],
    )
  ).rows.map((row) => row.action);

async function check(userId: number, email: string) {
  const notices = captureNotices();
  const user = await loadUser(userId);
  await requestWorkEmailCode(
    user,
    { fullName: 'Zed Example', jobTitle: 'Head', email },
    { ip: null },
  );
  return confirmWorkEmailCode(user, codeIn(notices.at(-1)));
}

describe('removing one person', () => {
  it('ends their check, leaves a colleague alone, and holds for the same mailbox', async () => {
    const zed = await addVerifiedHiringUser('zed', 'zed@harbourline.example', NAME);
    const yan = await addVerifiedHiringUser('yan', 'yan@harbourline.example');
    const who = { companyId: zed.companyId, userId: zed.user.id };
    await removeCompanyPerson(who, BY);
    expect(await loadUser(zed.user.id)).toMatchObject({
      companyId: null,
      isWorkEmailVerified: false,
    });
    expect(await loadUser(yan.user.id)).toMatchObject({ isWorkEmailVerified: true });
    const people = await listCompanyPeople(zed.companyId);
    expect(people.verified.map((person) => person.userId)).toEqual([yan.user.id]);
    expect(people.removed).toEqual([expect.objectContaining({ userId: zed.user.id })]);

    await expect(check(zed.user.id, 'zed@harbourline.example')).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(check(zed.user.id, 'zed.two@harbourline.example')).rejects.toMatchObject({
      code: 'conflict',
    });
    const again = await addHiringUser('zed.again');
    await expect(check(again.id, 'zed@harbourline.example')).rejects.toMatchObject({
      code: 'conflict',
    });

    await letPersonBack(who, BY);
    expect(await check(zed.user.id, 'zed@harbourline.example')).toMatchObject({
      companyId: zed.companyId,
    });
    expect(await audits('hiring.person_%')).toEqual([
      'hiring.person_removed',
      'hiring.person_let_back',
    ]);
  });

  it('is refused for someone who does not act for the company, without a trace', async () => {
    const zed = await addVerifiedHiringUser('zed', 'zed@harbourline.example', NAME);
    const who = { companyId: zed.companyId + 1, userId: zed.user.id };
    await expect(removeCompanyPerson(who, BY)).rejects.toMatchObject({ code: 'not_found' });
    await expect(letPersonBack(who, BY)).rejects.toMatchObject({ code: 'not_found' });
    expect(await audits('hiring.person_%')).toEqual([]);
  });

  it('does not keep the address', async () => {
    const zed = await addVerifiedHiringUser('zed', 'zed@harbourline.example', NAME);
    await removeCompanyPerson({ companyId: zed.companyId, userId: zed.user.id }, BY);
    const { rows } = await getPool().query('SELECT * FROM removed_company_people');
    expect(JSON.stringify(rows)).not.toContain('harbourline.example');
  });
});

describe('reviewing a company', () => {
  it('writes to the audit log only when something changed', async () => {
    const zed = await addVerifiedHiringUser('zed', 'zed@harbourline.example', NAME);
    expect(await markCompanyReviewed(zed.companyId, false)).toBe(false);
    expect(await markCompanyReviewed(zed.companyId, true)).toBe(true);
    expect(await markCompanyReviewed(zed.companyId, true)).toBe(false);
    expect(await audits('company.review%')).toEqual(['company.reviewed']);
  });

  it('cannot go round a hold, which keeps the company out of the list to review', async () => {
    const zed = await addVerifiedHiringUser('zed', 'zed@harbourline.example', NAME);
    await holdCompany(zed.companyId, { reason: 'identity', ...BY });
    await expect(markCompanyReviewed(zed.companyId, true)).rejects.toMatchObject({
      code: 'conflict',
    });
    expect((await listCompaniesToReview()).companies).toEqual([]);
    await liftCompanyHold(zed.companyId, BY);
    expect((await listCompaniesToReview()).companies).toHaveLength(1);
  });
});
