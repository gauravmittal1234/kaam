import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { COMPANY_HELD_OUTREACH_JOB, holdCompany, liftCompanyHold } from '@/modules/companies';
import { approvePitch, getPitch, PITCH_ON_HOLD, retryPitch, startPitch } from '@/modules/pitch';
import { resetPorts } from '@/ports/registry';
import {
  approveAsShown,
  eventKinds,
  messageRow,
  messagesOf,
  sendPitch,
  setUpOutreachWorld,
  type OutreachWorld,
} from '@/test/outreach';
import { saveDraft, sendDraft } from './drafts';
import { cancelFollowUpsOfHeldCompany } from './hold';
import { requestSend, runSend } from './send';

/**
 * Nothing goes to a company Rolish has not reviewed or has on hold: not a new pitch, not one
 * already queued, and no follow-up. Tidewater is a listed company nobody has joined, which
 * counts as reviewed: the other tests of this module pitch to it freely.
 */

const NOW = new Date('2026-12-26T06:00:00Z');
const now = { now: NOW };
const LATER = new Date('2026-12-31T06:00:00Z');
const refused = { code: 'conflict', message: PITCH_ON_HOLD };
let world: OutreachWorld;

beforeEach(async () => {
  world = await setUpOutreachWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const hold = () => holdCompany(world.companyId, { reason: 'reports', by: 'staff:100' }, now);
/** As a company a hiring user added, which nobody has looked at. */
const makeUnreviewed = () =>
  getPool().query(
    'UPDATE companies SET created_by_user_id = $2, reviewed_at = NULL WHERE id = $1',
    [world.companyId, world.asha],
  );

describe.each([
  ['on hold', hold],
  ['not reviewed', makeUnreviewed],
])('a company that is %s', (_name, stop) => {
  it('gets no new pitch, and one that failed is not tried again', async () => {
    await getPool().query(`UPDATE pitches SET status = 'failed'`);
    await stop();
    await expect(retryPitch(world.asha, world.pitchId, now)).rejects.toMatchObject(refused);
    await getPool().query('UPDATE pitches SET deleted_at = now()');
    await expect(startPitch(world.asha, world.roleId, now)).rejects.toMatchObject(refused);
    const { rows } = await getPool().query('SELECT id FROM pitches WHERE deleted_at IS NULL');
    expect(rows).toEqual([]);
  });

  it('cannot be approved for, and the screen says why', async () => {
    await stop();
    await expect(approvePitch(world.asha, world.pitchId, now)).rejects.toMatchObject(refused);
    const pitch = await getPitch(world.asha, world.pitchId);
    expect(pitch?.approval.blockers).toContain(PITCH_ON_HOLD);
    expect(pitch?.company.isOnHold).toBe(true);
  });

  it('is not sent an approved pitch, and the approval stands', async () => {
    await approvePitch(world.asha, world.pitchId, now);
    await stop();
    await expect(requestSend(world.asha, world.pitchId, now)).rejects.toMatchObject(refused);
    expect(await messagesOf(world.pitchId)).toEqual([]);
    expect((await getPitch(world.asha, world.pitchId))?.status).toBe('approved');
  });

  it('is not sent a pitch that was queued before', async () => {
    await approvePitch(world.asha, world.pitchId, now);
    const { messageId } = await requestSend(world.asha, world.pitchId, now);
    await stop();
    await runSend(messageId, now);
    expect(world.mail.sent).toEqual([]);
    expect(await messageRow(messageId)).toMatchObject({ status: 'failed', failure: PITCH_ON_HOLD });
  });

  it('is not sent a follow-up, at any step', async () => {
    await sendPitch(world, NOW);
    const followUps = (await messagesOf(world.pitchId)).filter((row) => row.kind === 'follow_up');
    const [first, second] = followUps;
    const text = { subject: 'Hello', body: 'A short follow-up.' };
    for (const row of [first!, second!]) await saveDraft(world.asha, row.id, text);
    await approveAsShown(world.asha, first!.id, { now: LATER });
    await sendDraft(world.asha, first!.id, { now: LATER });
    await stop();
    await runSend(first!.id, { now: LATER });
    expect(world.mail.sent).toHaveLength(1);
    expect(await messageRow(first!.id)).toMatchObject({ status: 'failed', failure: PITCH_ON_HOLD });
    await expect(approveAsShown(world.asha, second!.id, { now: LATER })).rejects.toMatchObject(
      refused,
    );
    await expect(sendDraft(world.asha, first!.id, { now: LATER })).rejects.toMatchObject(refused);
  });
});

describe('when a hold starts', () => {
  it('waiting follow-ups are cancelled, and the candidate is told once in neutral words', async () => {
    await sendPitch(world, NOW);
    world.notices.length = 0;
    await hold();
    const { rows } = await getPool().query('SELECT payload FROM jobs WHERE kind = $1', [
      COMPANY_HELD_OUTREACH_JOB,
    ]);
    expect(rows).toEqual([{ payload: { companyId: world.companyId } }]);

    await cancelFollowUpsOfHeldCompany(world.companyId, now);
    await cancelFollowUpsOfHeldCompany(world.companyId, now);
    const followUps = (await messagesOf(world.pitchId)).filter((row) => row.kind === 'follow_up');
    expect(followUps.length).toBeGreaterThan(0);
    for (const row of followUps) {
      expect(row).toMatchObject({ status: 'cancelled', cancel_reason: 'hold' });
    }
    expect(
      (await eventKinds(world.pitchId)).filter((k) => k === 'follow_ups_cancelled'),
    ).toHaveLength(1);
    expect(world.notices.map((notice) => notice.to)).toEqual(['asha@example.test']);
    expect(world.notices[0]?.body).toMatch(/on hold while Rolish checks/);
    expect(JSON.stringify(world.notices[0])).not.toMatch(/tidewater|product manager|priya|report/i);

    // Lifting it lets new pitches go. It does not write to anyone by itself.
    await liftCompanyHold(world.companyId, { by: 'staff:100' });
    expect((await messageRow(followUps[0]!.id)).status).toBe('cancelled');
  });

  it('a pitch that was with the mailbox already gets no follow-ups', async () => {
    await approvePitch(world.asha, world.pitchId, now);
    const { messageId } = await requestSend(world.asha, world.pitchId, now);
    const send = world.mail.send.bind(world.mail);
    world.mail.send = async (mail) => {
      await hold();
      return send(mail);
    };
    await runSend(messageId, now);
    expect((await messagesOf(world.pitchId)).map((row) => [row.kind, row.status])).toEqual([
      ['first', 'sent'],
    ]);
  });

  it('that was lifted before the work was done, nothing is cancelled', async () => {
    await sendPitch(world, NOW);
    await hold();
    await liftCompanyHold(world.companyId, { by: 'staff:100' });
    await cancelFollowUpsOfHeldCompany(world.companyId, now);
    expect((await messagesOf(world.pitchId)).some((row) => row.status === 'cancelled')).toBe(false);
  });

  it('the approved pitch can be sent once it is lifted', async () => {
    await approvePitch(world.asha, world.pitchId, now);
    await hold();
    await liftCompanyHold(world.companyId, { by: 'staff:100' });
    const { messageId } = await requestSend(world.asha, world.pitchId, now);
    await runSend(messageId, now);
    expect(world.mail.sent).toHaveLength(1);
  });
});
