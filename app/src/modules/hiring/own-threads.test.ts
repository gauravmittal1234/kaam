import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { shownName } from '@/lib/shown-name';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { APPLIED, setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { moveStage, sendHiringMessage } from './applications';
import {
  getHiringAttention,
  listOwnApplications,
  sendCandidateMessage,
  threadsOf,
} from './candidate';

/** The place an application has in the candidate's Messages, built from what really happened. */

let world: ApplicationWorld;
beforeEach(async () => {
  world = await setUpApplicationWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const at = (time: string) => ({ now: new Date(`2026-12-26T${time}:00Z`) });
const threads = async (openId?: number) => threadsOf(await listOwnApplications(world.asha), openId);
const madeOnRolish = () =>
  getPool().query("UPDATE applications SET source = 'kaam_apply' WHERE id = $1", [
    world.applicationId,
  ]);

describe('an application in the candidate’s Messages', () => {
  it('is there from the start when it was made on Rolish, with the date it was made', async () => {
    await madeOnRolish();
    const [thread] = await threads();
    expect(thread?.latest).toEqual({
      text: `You applied to ${shownName(thread?.companyName ?? '')}`,
      at: APPLIED,
      isMine: false,
    });
    expect(thread?.unreadMessages).toBe(0);
  });

  it('says that the company shortlisted them, when it did, and counts no message for it', async () => {
    await madeOnRolish();
    await moveStage(world.priya.actor, world.applicationId, 'shortlisted', at('08:00'));
    const [thread] = await threads();
    expect(thread?.latest).toEqual({
      text: `${shownName(thread?.companyName ?? '')} shortlisted you`,
      at: at('08:00').now,
      isMine: false,
    });
    expect(thread?.timeline.map((event) => event.line)).toEqual([
      `You applied to ${shownName(thread?.companyName ?? '')}`,
      `${shownName(thread?.companyName ?? '')} shortlisted you`,
    ]);
    expect((await getHiringAttention(world.asha)).unreadMessages).toBe(0);
    // Being shortlisted does not let them write: the team still writes first.
    expect(thread?.canReply).toBe(false);
    await expect(
      sendCandidateMessage(world.asha, world.applicationId, 'Hello', at('08:05')),
    ).rejects.toThrow('once the hiring team has written');
  });

  it('shows the last thing that happened, a message or a step of the team', async () => {
    await madeOnRolish();
    await moveStage(world.priya.actor, world.applicationId, 'shortlisted', at('08:00'));
    await sendHiringMessage(world.priya.actor, world.applicationId, 'Can we talk?', at('09:00'));
    const [thread] = await threads();
    expect(thread?.latest).toMatchObject({ text: 'Can we talk?', isMine: false });
    expect(thread?.unreadMessages).toBe(1);
    await sendCandidateMessage(world.asha, world.applicationId, 'Yes.', at('09:30'));
    expect((await threads())[0]?.latest).toMatchObject({ text: 'Yes.', isMine: true });
    await moveStage(world.priya.actor, world.applicationId, 'interview', at('10:00'));
    expect((await threads())[0]?.latest.text).toContain('moved you to the interview stage');
  });

  it('gives a pitch sent by email no second place until the team does something here', async () => {
    expect(await threads()).toEqual([]);
    // The one that is open is in the list all the same.
    expect(await threads(world.applicationId)).toHaveLength(1);
    await moveStage(world.priya.actor, world.applicationId, 'shortlisted', at('08:00'));
    expect(await threads()).toHaveLength(1);
  });
});
