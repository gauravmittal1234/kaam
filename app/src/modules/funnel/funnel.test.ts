import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { indiaDate } from '@/lib/india-time';
import { addOutsideInterview } from '@/modules/interviews';
import { listCurrentApplications, markSelfSent, setStage, undoSelfSent } from '@/modules/outreach';
import { resetPorts } from '@/ports/registry';
import { sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { addCandidate } from '@/test/pitch';
import { getFunnelView, guessRoleType, saveFunnelGoals } from './index';

let world: OutreachWorld;
beforeEach(async () => {
  world = await setUpOutreachWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const counts = async (userId = world.asha) => (await getFunnelView(userId)).counts;
const markSent = () =>
  markSelfSent(world.asha, world.pitchId, { via: 'linkedin', on: indiaDate(new Date()) });

describe('the funnel of one person', () => {
  it('leaves drafts out, and counts what Rolish sent', async () => {
    expect(await counts()).toEqual({ applied: 0, replied: 0, interview: 0, offer: 0 });
    await sendPitch(world);
    const view = await getFunnelView(world.asha);
    expect(view.counts).toEqual({ applied: 1, replied: 0, interview: 0, offer: 0 });
    expect(view.weeks).toHaveLength(8);
    expect(view.weeks.at(-1)!.count).toBe(1);
    expect(view.applications[0]).toMatchObject({ pitchId: world.pitchId, steps: ['applied'] });
  });

  it('keeps the interview of an application that was then not a fit', async () => {
    await sendPitch(world);
    await setStage(world.asha, world.pitchId, 'interview');
    await setStage(world.asha, world.pitchId, 'not_a_fit');
    expect(await counts()).toEqual({ applied: 1, replied: 0, interview: 1, offer: 0 });
  });

  it('counts one they sent themself, and forgets it when they take that back', async () => {
    await markSent();
    await setStage(world.asha, world.pitchId, 'replied');
    expect(await counts()).toMatchObject({ applied: 1, replied: 1 });
    await setStage(world.asha, world.pitchId, 'sent');
    expect(await counts()).toMatchObject({ applied: 1, replied: 0 });
    await undoSelfSent(world.asha, world.pitchId);
    expect(await counts()).toMatchObject({ applied: 0 });
  });

  it('still counts an answer stored under the word the stage had before', async () => {
    await markSent();
    await setStage(world.asha, world.pitchId, 'replied');
    await setStage(world.asha, world.pitchId, 'not_a_fit');
    await getPool().query(
      `UPDATE outreach_events SET detail = 'Replied' WHERE user_id = $1 AND detail = 'Heard back'`,
      [world.asha],
    );
    expect(await counts()).toMatchObject({ applied: 1, replied: 1 });
  });

  it('says when an interview belongs to no application', async () => {
    await addOutsideInterview(world.asha, {
      companyName: 'Elsewhere (fictional)',
      roleTitle: 'Role',
      startsAt: '2027-01-05T16:00',
      durationMinutes: 45,
      format: 'phone',
      place: '',
      attendees: '',
      note: '',
    });
    const view = await getFunnelView(world.asha);
    expect(view.counts.interview).toBe(0);
    expect(view.unlinked).toEqual({ interviews: 1, offers: 0 });
  });

  it('counts one interview once, with the application it is typed in for', async () => {
    const roleTitle = (await listCurrentApplications(world.asha))[0]!.roleTitle;
    const typed = {
      companyName: 'tidewater pay',
      roleTitle,
      startsAt: '2027-01-05T16:00',
      durationMinutes: 45,
      format: 'phone',
      place: '',
      attendees: '',
      note: '',
    };
    // Not sent through Rolish or marked: it is said beside the counts, not lost.
    await addOutsideInterview(world.asha, typed);
    expect(await getFunnelView(world.asha)).toMatchObject({
      counts: { applied: 0, interview: 0 },
      unlinked: { interviews: 1, offers: 0 },
    });
    await markSent();
    expect(await getFunnelView(world.asha)).toMatchObject({
      counts: { applied: 1, interview: 1 },
      unlinked: { interviews: 0, offers: 0 },
    });
  });

  it('never shows another person’s', async () => {
    await sendPitch(world);
    await saveFunnelGoals(world.asha, { roleType: 'design', weeklyGoal: 33 });
    const other = await getFunnelView(await addCandidate('other'));
    expect(other.counts.applied).toBe(0);
    expect(other.applications).toEqual([]);
    expect(other).toMatchObject({ roleType: 'product', isRoleTypeChosen: false, weeklyGoal: 5 });
  });
});

describe('what they set', () => {
  it('is guessed first, then kept, one part at a time', async () => {
    expect(await getFunnelView(world.asha)).toMatchObject({ roleType: 'product', weeklyGoal: 5 });
    await saveFunnelGoals(world.asha, { roleType: 'legal' });
    expect((await getFunnelView(world.asha)).roleType).toBe('legal');
    await saveFunnelGoals(world.asha, { roleType: 'product', weeklyGoal: 15 });
    await saveFunnelGoals(world.asha, { roleType: 'sales' });
    expect(await getFunnelView(world.asha)).toMatchObject({
      roleType: 'sales',
      isRoleTypeChosen: true,
      weeklyGoal: 15,
    });
  });

  it('has limits', async () => {
    for (const input of [
      { weeklyGoal: 0 },
      { weeklyGoal: 41 },
      { weeklyGoal: 2.5 },
      { weeklyGoal: '10' },
      { roleType: 'astronaut' },
      { weeklyGoal: 10, userId: 1 },
      {},
      null,
    ]) {
      await expect(saveFunnelGoals(world.asha, input)).rejects.toMatchObject({
        code: 'validation',
      });
    }
    await saveFunnelGoals(world.asha, { weeklyGoal: 1 });
    await saveFunnelGoals(world.asha, { weeklyGoal: 40 });
    const { rows } = await getPool().query('SELECT weekly_goal FROM funnel_goals');
    expect(rows).toEqual([{ weekly_goal: 40 }]);
  });

  it('guesses the role type from their titles', () => {
    expect(guessRoleType(['Senior Backend Engineer'])).toBe('engineering');
    expect(guessRoleType(['Zookeeper', 'Customer Success Manager'])).toBe('support');
    expect(guessRoleType(['Zookeeper'])).toBeNull();
  });
});
