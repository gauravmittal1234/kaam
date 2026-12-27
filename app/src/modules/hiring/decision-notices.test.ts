import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { registeredHandlers, runOnce } from '@/lib/jobs/worker';
import { getLogger } from '@/lib/logger';
import {
  declineCompany,
  holdCompany,
  liftCompanyHold,
  upsertSampleCompany,
} from '@/modules/companies';
import { NoticeInDoubt, type Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import {
  addHiringUser,
  addVerifiedHiringUser,
  captureNotices,
  codeIn,
  type VerifiedHiring,
} from '@/test/hiring';
import { addOpenRole } from '@/test/roles';
import { HIRING_DECISION_JOB, sendDecisionNotice } from './decision-notices';
import './jobs';
import { listCompaniesToReview, resolveHeldCompany } from './review';
import {
  confirmWorkEmailCode,
  leaveCompany,
  markCompanyReviewed,
  requestWorkEmailCode,
} from './verify';

let meera: VerifiedHiring;
let notices: Notice[];

beforeEach(async () => {
  await resetDatabase();
  meera = await addVerifiedHiringUser('meera', 'meera@harbourline.example', {
    companyName: 'Harbourline (fictional)',
  });
  await getPool().query('DELETE FROM jobs');
  notices = captureNotices();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

/** Run every hiring job that is due, as the worker does. */
async function work(): Promise<void> {
  const handlers = Object.fromEntries(
    Object.entries(registeredHandlers()).filter(([kind]) =>
      ['hiring.decision', 'hiring.company_held'].includes(kind),
    ),
  );
  while ((await runOnce({ workerId: 'test', handlers, logger: getLogger() })) !== 'idle');
}
const approve = () => markCompanyReviewed(meera.companyId, true);
const hold = () => holdCompany(meera.companyId, { reason: 'misuse', by: 'staff:100' });

/** Somebody at another domain who asks for a name that is taken. */
async function askForTakenName(label: string, email: string) {
  const user = await addHiringUser(label);
  await requestWorkEmailCode(
    user,
    { fullName: 'Cole Example', jobTitle: 'Recruiter', email, companyName: 'Tidewater Pay' },
    { ip: null },
  );
  await confirmWorkEmailCode(user, codeIn(notices.at(-1)));
  notices.length = 0;
  return user;
}

describe('the email about a company that waited for review', () => {
  it('goes to its verified people once, with a link and without names', async () => {
    const colleague = await addVerifiedHiringUser('ravi', 'ravi@harbourline.example');
    notices = captureNotices();
    await approve();
    expect(notices).toEqual([]);
    await work();
    expect(notices.map((notice) => notice.to).sort()).toEqual(
      [meera.user.email, colleague.user.email].sort(),
    );
    expect(notices[0]!.subject).toBe('Rolish: your company is approved');
    expect(notices[0]!.body).toMatch(/\/hiring$/);
    expect(JSON.stringify(notices)).not.toMatch(/Harbourline|Meera/);
  });

  it('is not sent again by a second run, or by the same decision made twice', async () => {
    await approve();
    const { rows } = await getPool().query<{ payload: unknown }>(
      'SELECT payload FROM jobs WHERE kind = $1',
      [HIRING_DECISION_JOB],
    );
    await Promise.all([sendDecisionNotice(rows[0]!.payload), sendDecisionNotice(rows[0]!.payload)]);
    await work();
    await markCompanyReviewed(meera.companyId, false);
    await approve();
    await work();
    expect(notices).toHaveLength(1);
  });

  it('says that a company which waited was put on hold, without the reason', async () => {
    await hold();
    await work();
    expect(notices).toHaveLength(1);
    expect(notices[0]!.subject).toBe('Rolish: your company is on hold');
    expect(notices[0]!.body).not.toMatch(/misuse/i);
    // Approved after all: that is another decision.
    await liftCompanyHold(meera.companyId, { by: 'staff:100' });
    await approve();
    await work();
    expect(notices.map((notice) => notice.subject)).toEqual([
      'Rolish: your company is on hold',
      'Rolish: your company is approved',
    ]);
  });

  it('says once that a company was declined, also after a hold, and closes its roles', async () => {
    await addOpenRole({ companyId: meera.companyId, title: 'Designer', provider: 'kaam' });
    await hold();
    await work();
    notices.length = 0;
    await declineCompany(meera.companyId, { by: 'staff:100' });
    await work();
    expect(notices.map((notice) => notice.subject)).toEqual([
      'Rolish: we did not accept your company',
    ]);
    const { rows } = await getPool().query('SELECT closed_at FROM roles');
    expect(rows[0].closed_at).not.toBeNull();
    await expect(markCompanyReviewed(meera.companyId, true)).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(declineCompany(meera.companyId, { by: 'staff:100' })).rejects.toMatchObject({
      code: 'conflict',
    });
    // Declined by mistake: it waits for review again.
    await liftCompanyHold(meera.companyId, { by: 'staff:100' });
    expect((await listCompaniesToReview()).companies).toHaveLength(1);
  });

  it('says only the decline when it follows a hold at once', async () => {
    await hold();
    await declineCompany(meera.companyId, { by: 'staff:100' });
    await work();
    expect(notices).toHaveLength(1);
    expect(notices[0]!.subject).toMatch(/did not accept/);
  });

  it('is not for a company that was approved', async () => {
    await approve();
    await expect(declineCompany(meera.companyId, { by: 'staff:100' })).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('says nothing about a hold on a company that was already approved', async () => {
    await approve();
    await work();
    notices.length = 0;
    await hold();
    await work();
    expect(notices).toEqual([]);
  });

  it('says nothing that is no longer true, or to someone who has left', async () => {
    await approve();
    await hold();
    await work();
    expect(notices).toEqual([]);
    await liftCompanyHold(meera.companyId, { by: 'staff:100' });
    await markCompanyReviewed(meera.companyId, false);
    await getPool().query('DELETE FROM hiring_decision_notices');
    await approve();
    await leaveCompany(meera.actor);
    await work();
    expect(notices).toEqual([]);
  });

  it('is tried again when it did not go, and not when it may have gone', async () => {
    await approve();
    const { rows } = await getPool().query<{ payload: unknown }>(
      'SELECT payload FROM jobs WHERE kind = $1',
      [HIRING_DECISION_JOB],
    );
    const failWith = (error: Error) =>
      overridePorts({ notify: { send: () => Promise.reject(error) } });
    failWith(new Error('refused'));
    await expect(sendDecisionNotice(rows[0]!.payload)).rejects.toThrow('refused');
    failWith(new NoticeInDoubt('no answer'));
    await expect(sendDecisionNotice(rows[0]!.payload)).rejects.toThrow('no answer');
    notices = captureNotices();
    await sendDecisionNotice(rows[0]!.payload);
    expect(notices).toEqual([]);
  });
});

describe('the email about a name that was held', () => {
  beforeEach(async () => {
    await upsertSampleCompany({
      name: 'Tidewater Pay (fictional)',
      websiteDomain: 'tidewater.example',
      industry: null,
      fundingStage: null,
      sizeBand: null,
      hqLocation: null,
      hasIndiaPresence: null,
      sources: {},
    });
  });

  it.each([
    ['attached', 'Rolish: you can start hiring'],
    ['created', 'Rolish: you can start hiring'],
    ['refused', 'Rolish: we did not accept the company you asked to add'],
  ] as const)('%s: everyone who asked from that domain hears once', async (decision, subject) => {
    const one = await askForTakenName('cole', 'cole@tidewater-jobs.example');
    const two = await askForTakenName('dina', 'dina@tidewater-jobs.example');
    await askForTakenName('else', 'else@tidewater-other.example');
    const held = (await listCompaniesToReview()).held.find(
      (item) => item.emailDomain === 'tidewater-jobs.example',
    );
    await resolveHeldCompany(held!.id, decision);
    await work();
    expect(notices.map((notice) => [notice.to, notice.subject]).sort()).toEqual([
      [one.email, subject],
      [two.email, subject],
    ]);
    expect(notices[0]!.body).toMatch(/\/hiring\/verify$/);
    // To the address they sign in with; the name they typed is not in it.
    expect(JSON.stringify(notices)).not.toMatch(/tidewater/i);
  });
});
