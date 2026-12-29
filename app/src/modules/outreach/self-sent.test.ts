import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb, getPool } from '@/lib/db';
import { addOutsideInterview } from '@/modules/interviews';
import {
  approvePitch,
  getPitch,
  getPitchIdsForRoles,
  listPitches,
  runPitchGeneration,
  saveDocument,
  startPitch,
} from '@/modules/pitch';
import { resetPorts } from '@/ports/registry';
import {
  eventKinds,
  messagesOf,
  sendPitch,
  setUpOutreachWorld,
  type OutreachWorld,
} from '@/test/outreach';
import { addCandidate, draftedPitch, setUpPitchWorld } from '@/test/pitch';
import {
  discardPitch,
  followStage,
  getTrackerPitch,
  listConversations,
  listTracker,
  markSelfSent,
  requestSend,
  runTick,
  setStage,
  undoSelfSent,
} from './index';

let world: OutreachWorld;
// Later than the pitch was started, whatever day the test runs on.
const NOW = new Date();
const TODAY = new Date(NOW.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const TOMORROW = new Date(NOW.getTime() + 330 * 60_000 + 86_400_000).toISOString().slice(0, 10);
const linkedin = { via: 'linkedin', on: TODAY };

beforeEach(async () => {
  world = await setUpOutreachWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const mark = (input: unknown = linkedin) => markSelfSent(world.asha, world.pitchId, input);
const tracked = async () => (await getTrackerPitch(world.asha, world.pitchId))!;
const linkInterview = () =>
  addOutsideInterview(world.asha, {
    pitchId: world.pitchId,
    companyName: '',
    roleTitle: '',
    startsAt: '2027-01-05T16:00',
    durationMinutes: 45,
    format: 'phone',
    place: '',
    attendees: '',
    note: '',
  });

describe('a pitch the candidate sent themself', () => {
  it('is at Sent, says who sent it, and starts nothing', async () => {
    await mark();
    const view = await tracked();
    expect(view).toMatchObject({
      stage: 'sent',
      sentAt: null,
      selfSent: { on: TODAY, via: 'linkedin' },
      followUps: [],
      page: null,
      channelText: null,
    });
    expect(view.timeline.map((event) => event.kind)).toEqual(['self_sent']);
    expect((await listTracker(world.asha)).funnel).toMatchObject({ sent: 1, drafted: 0 });
    // Not a conversation: Rolish has no thread to read.
    expect(await listConversations(world.asha)).toEqual([]);
    await runTick();
    expect(await messagesOf(world.pitchId)).toEqual([]);
    expect(world.mail.sent).toEqual([]);
    const { rows } = await getPool().query(`SELECT 1 FROM jobs WHERE kind LIKE 'outreach.%'`);
    expect(rows).toEqual([]);
  });

  it('needs nobody to write to, and no checked text', async () => {
    const bare = await setUpPitchWorld();
    const pitchId = await draftedPitch(bare);
    await saveDocument(bare.asha, pitchId, 'email', {
      title: 'Hello',
      body: 'Hello,\n\nI won an award in 2020.\n\nAsha Sample',
    });
    expect((await getPitch(bare.asha, pitchId))!.counts.notChecked).toBeGreaterThan(0);
    await getPool().query('UPDATE pitch_recipients SET deleted_at = now()');
    await markSelfSent(bare.asha, pitchId, { via: 'company_page', on: TODAY });
    expect((await getTrackerPitch(bare.asha, pitchId))!.stage).toBe('sent');
  });

  it('is kept as it was: no edit, no approval and no send by Rolish', async () => {
    await approvePitch(world.asha, world.pitchId);
    await mark();
    const edit = { title: 'New', body: 'New text.' };
    await expect(saveDocument(world.asha, world.pitchId, 'email', edit)).rejects.toThrow(
      /sent by you/,
    );
    await expect(approvePitch(world.asha, world.pitchId)).rejects.toThrow(/sent by you/);
    await expect(requestSend(world.asha, world.pitchId)).rejects.toThrow(/sent by you/);
    expect((await getPitch(world.asha, world.pitchId))!.status).toBe('approved');
  });

  it('refuses a day to come, a day before it was started, and anything not on the list', async () => {
    for (const input of [
      { ...linkedin, on: TOMORROW },
      { ...linkedin, on: '2020-01-01' },
      { ...linkedin, on: '2026-02-31' },
      { ...linkedin, via: 'pigeon' },
      null,
    ]) {
      await expect(mark(input)).rejects.toMatchObject({ code: 'validation' });
    }
    expect((await tracked()).stage).toBe('drafted');
  });

  it('is for its owner only, once, and never over a send by Rolish', async () => {
    const other = await addCandidate('other');
    await expect(markSelfSent(other, world.pitchId, linkedin)).rejects.toMatchObject({
      code: 'not_found',
    });
    await approvePitch(world.asha, world.pitchId);
    await requestSend(world.asha, world.pitchId);
    await expect(mark()).rejects.toThrow(/is sending/);
  });

  it('takes any stage after, follows an interview, and can be undone only while at Sent', async () => {
    await mark();
    await setStage(world.asha, world.pitchId, 'replied');
    await expect(undoSelfSent(world.asha, world.pitchId)).rejects.toThrow(/moved on/);
    await getDb().transaction((tx) =>
      followStage(tx, world.asha, world.pitchId, 'interview', new Date()),
    );
    expect((await tracked()).stage).toBe('interview');
    await setStage(world.asha, world.pitchId, 'sent');
    await undoSelfSent(world.asha, world.pitchId);
    expect(await tracked()).toMatchObject({ stage: 'drafted', selfSent: null });
    expect(await eventKinds(world.pitchId)).toEqual([
      'self_sent',
      'stage_changed',
      'stage_followed',
      'stage_changed',
      'self_sent_undone',
    ]);
  });

  it('stays marked while an interview is on it, whatever the stage says', async () => {
    await mark();
    await linkInterview();
    await setStage(world.asha, world.pitchId, 'sent');
    await expect(undoSelfSent(world.asha, world.pitchId)).rejects.toThrow(/an interview/);
    expect((await tracked()).selfSent).not.toBeNull();
  });

  it('counts “Heard back” said by hand on a pitch Rolish sent as no reply', async () => {
    await sendPitch(world);
    await setStage(world.asha, world.pitchId, 'replied');
    expect(await getTrackerPitch(world.asha, world.pitchId)).toMatchObject({
      stage: 'replied',
      replyCount: 0,
    });
  });
});

describe('discarding a pitch that never went', () => {
  it('takes it off every list, keeps the row, and lets them start again', async () => {
    await discardPitch(world.asha, world.pitchId);
    expect(await listPitches(world.asha)).toEqual([]);
    expect(await getPitch(world.asha, world.pitchId)).toBeNull();
    expect((await getPitchIdsForRoles(world.asha, [world.roleId])).size).toBe(0);
    const { rows } = await getPool().query(
      `SELECT p.deleted_at, a.actor_user_id FROM pitches p
       JOIN audit_logs a ON a.subject_id = p.id AND a.action = 'pitch.discarded'
       WHERE p.id = $1`,
      [world.pitchId],
    );
    expect(rows).toEqual([{ deleted_at: expect.any(Date), actor_user_id: world.asha }]);
    const again = await startPitch(world.asha, world.roleId);
    expect(again.created).toBe(true);
    expect(again.pitchId).not.toBe(world.pitchId);
  });

  it('also stops one that is still being written', async () => {
    await discardPitch(world.asha, world.pitchId);
    const { pitchId } = await startPitch(world.asha, world.roleId);
    await discardPitch(world.asha, pitchId);
    const { rows } = await getPool().query<{ id: number }>(
      'SELECT id FROM pitch_runs WHERE pitch_id = $1',
      [pitchId],
    );
    await runPitchGeneration(pitchId, rows[0]!.id);
    const versions = await getPool().query(
      'SELECT 1 FROM pitch_document_versions WHERE pitch_id = $1',
      [pitchId],
    );
    expect(versions.rowCount).toBe(0);
  });

  it('refuses one that went, whoever sent it, one on its way, and anyone else’s', async () => {
    const discard = (userId = world.asha) => discardPitch(userId, world.pitchId);
    await expect(discard(await addCandidate('other'))).rejects.toMatchObject({ code: 'not_found' });
    await mark();
    await expect(discard()).rejects.toThrow(/kept as a record/);
    await undoSelfSent(world.asha, world.pitchId);
    await approvePitch(world.asha, world.pitchId);
    await requestSend(world.asha, world.pitchId);
    await expect(discard()).rejects.toThrow(/sending/);
    await getPool().query("UPDATE outreach_messages SET status = 'failed'");
    await linkInterview();
    await expect(discard()).rejects.toThrow(/an interview/);
    expect(await listPitches(world.asha)).toHaveLength(1);
  });
});
