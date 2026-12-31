import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getConfig } from '@/lib/config';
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
import { createSession, getSessionUser } from '@/lib/auth/sessions';
import { listCompaniesToReview } from './review';
import { letColleagueBack, listRemovedColleagues, removeColleague } from './team';
import { TEAM_REMOVALS_PER_DAY } from './types';
import {
  confirmWorkEmailCode,
  letPersonBack,
  listCompanyPeople,
  listTeam,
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

describe('a mailbox under another spelling', () => {
  const removed = async (email: string) => {
    const zed = await addVerifiedHiringUser('zed', email, NAME);
    await removeCompanyPerson({ companyId: zed.companyId, userId: zed.user.id }, BY);
    return zed;
  };
  const comesBackAs = async (email: string) => check((await addHiringUser('again')).id, email);

  it('does not bring a removed person back with a plus tag', async () => {
    await removed('zed@harbourline.example');
    await expect(comesBackAs('Zed+2@harbourline.example')).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('nor without the tag they had, also when the block is older than this rule', async () => {
    const zed = await removed('zed+hiring@harbourline.example');
    // As it was kept before: the hash of the address with its tag.
    await getPool().query('UPDATE removed_company_people SET work_email_hash = $1', [
      createHmac('sha256', getConfig().authSecret)
        .update('removed-work-email:zed+hiring@harbourline.example')
        .digest('hex'),
    ]);
    await expect(comesBackAs('zed@harbourline.example')).rejects.toMatchObject({
      code: 'conflict',
    });
    // Somebody else there is not kept out, nor by a code the removed person asked for.
    await requestWorkEmailCode(
      await loadUser(zed.user.id),
      { fullName: 'Zed Example', jobTitle: 'Head', email: 'yan@harbourline.example' },
      { ip: null },
    );
    const yan = await addHiringUser('yan');
    expect(await check(yan.id, 'yan@harbourline.example')).toMatchObject({
      companyId: zed.companyId,
    });
  });

  it('is one address, which one account can have', async () => {
    await addVerifiedHiringUser('zed', 'zed+a@harbourline.example', NAME);
    const notices = captureNotices();
    const user = await loadUser((await addHiringUser('again')).id);
    const who = { fullName: 'Zed Example', jobTitle: 'Head', email: 'zed+b@harbourline.example' };
    await requestWorkEmailCode(user, who, { ip: null });
    expect(notices.at(-1)?.body).toContain('already the work email of another hiring account');
  });
});

describe('a team that takes somebody off', () => {
  const pair = async () => {
    const zed = await addVerifiedHiringUser('zed', 'zed@harbourline.example', NAME);
    const yan = await addVerifiedHiringUser('yan', 'yan@harbourline.example');
    return { zed, yan };
  };

  it('ends their access and their sessions at once, tells them, and writes it down', async () => {
    const { zed, yan } = await pair();
    const { token } = await createSession(yan.user.id);
    const notices = captureNotices();
    await removeColleague(zed.actor, yan.user.id);
    expect(await getSessionUser(token)).toBeNull();
    expect(await loadUser(yan.user.id)).toMatchObject({
      companyId: null,
      isWorkEmailVerified: false,
    });
    // A request that had begun before does nothing any more.
    await expect(removeColleague(yan.actor, zed.user.id)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect((await listTeam(zed.actor)).map(({ userId }) => userId)).toEqual([zed.user.id]);
    expect(notices.map(({ to }) => to)).toEqual([(await loadUser(yan.user.id)).email]);
    expect(notices[0]?.body).not.toMatch(/zed|harbourline/i);
    const { rows } = await getPool().query(
      "SELECT actor_user_id, subject_id, detail FROM audit_logs WHERE action = 'hiring.colleague_removed'",
    );
    expect(rows).toEqual([
      {
        actor_user_id: zed.user.id,
        subject_id: zed.companyId,
        detail: { userId: yan.user.id },
      },
    ]);
  });

  it('keeps them out until a colleague lets them back', async () => {
    const { zed, yan } = await pair();
    await removeColleague(zed.actor, yan.user.id);
    await expect(check(yan.user.id, 'yan@harbourline.example')).rejects.toMatchObject({
      code: 'conflict',
    });
    expect(await listRemovedColleagues(zed.actor)).toEqual([
      expect.objectContaining({ userId: yan.user.id }),
    ]);
    await letColleagueBack(zed.actor, yan.user.id);
    expect(await listRemovedColleagues(zed.actor)).toEqual([]);
    expect(await check(yan.user.id, 'yan@harbourline.example')).toMatchObject({
      companyId: zed.companyId,
    });
  });

  it('never the last person, somebody of another company, or while on hold', async () => {
    const { zed, yan } = await pair();
    const other = await addVerifiedHiringUser('una', 'una@tidewater.example', {
      companyName: 'Tidewater (fictional)',
    });
    await expect(removeColleague(zed.actor, zed.user.id)).rejects.toMatchObject({
      code: 'validation',
    });
    const refused = { code: 'not_found' };
    await expect(removeColleague(other.actor, yan.user.id)).rejects.toMatchObject(refused);
    await expect(removeColleague(zed.actor, other.user.id)).rejects.toMatchObject(refused);
    await expect(removeColleague(zed.actor, 2_000_000_000)).rejects.toMatchObject(refused);
    await holdCompany(zed.companyId, { reason: 'identity', ...BY });
    await expect(removeColleague(zed.actor, yan.user.id)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await listTeam(zed.actor)).toHaveLength(2);
  });

  it('of two who take each other off at the same moment, one stays', async () => {
    const { zed, yan } = await pair();
    const done = await Promise.allSettled([
      removeColleague(zed.actor, yan.user.id),
      removeColleague(yan.actor, zed.user.id),
    ]);
    expect(done.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    const users = await Promise.all([loadUser(zed.user.id), loadUser(yan.user.id)]);
    expect(users.filter(({ isWorkEmailVerified }) => isWorkEmailVerified)).toHaveLength(1);
  });

  it('cannot undo what staff decided', async () => {
    const { zed, yan } = await pair();
    await removeCompanyPerson({ companyId: zed.companyId, userId: yan.user.id }, BY);
    expect(await listRemovedColleagues(zed.actor)).toEqual([]);
    await expect(letColleagueBack(zed.actor, yan.user.id)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('cannot empty a whole team in a day', async () => {
    const { zed } = await pair();
    for (let n = 0; n < TEAM_REMOVALS_PER_DAY; n += 1) {
      const more = await addVerifiedHiringUser(`p${n}`, `p${n}@harbourline.example`);
      await removeColleague(zed.actor, more.user.id);
    }
    const last = await addVerifiedHiringUser('last', 'last@harbourline.example');
    await expect(removeColleague(zed.actor, last.user.id)).rejects.toMatchObject({
      code: 'rate_limited',
    });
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
