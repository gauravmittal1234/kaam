import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { overridePorts, resetPorts } from '@/ports/registry';
import {
  APPLIED,
  putOnHold,
  setUpApplicationWorld,
  type ApplicationWorld,
} from '@/test/applications';
import { runHiringAlerts } from './alerts';
import * as hiring from './index';

let world: ApplicationWorld;
const after = (minutes: number) => ({ now: new Date(APPLIED.getTime() + minutes * 60_000) });

beforeEach(async () => {
  world = await setUpApplicationWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('emails to a hiring team', () => {
  it('tells each verified member of that company once, with counts and nothing else', async () => {
    expect(await runHiringAlerts(after(5))).toEqual({ sent: 2 });
    expect(world.notices.map((notice) => notice.to).sort()).toEqual([
      world.priya.user.email,
      world.ravi.user.email,
    ]);
    const [notice] = world.notices;
    expect(notice!.subject).toBe('Rolish: 1 new applicant');
    expect(notice!.body).toContain('/hiring');
    expect(JSON.stringify(notice)).not.toMatch(/Asha|Product Manager|Tidewater Pay/);
    expect(await runHiringAlerts(after(400))).toEqual({ sent: 0 });
  });

  it('leaves alone who switched them off, and nobody else', async () => {
    const { priya, ravi } = world;
    await hiring.setAlertsOn(priya.user.id, false);
    expect(await hiring.areAlertsOn(priya.user.id)).toBe(false);
    expect(await hiring.areAlertsOn(ravi.user.id)).toBe(true);
    expect(await runHiringAlerts(after(5))).toEqual({ sent: 1 });
    expect(world.notices.map((notice) => notice.to)).toEqual([ravi.user.email]);
    expect(world.notices[0]!.body).toContain('/hiring/account#emails');
    await hiring.setAlertsOn(priya.user.id, true);
    expect(await runHiringAlerts(after(10))).toEqual({ sent: 1 });
  });

  it('two runs at once do not tell anyone twice', async () => {
    const runs = await Promise.all([runHiringAlerts(after(5)), runHiringAlerts(after(5))]);
    expect(runs[0]!.sent + runs[1]!.sent).toBe(2);
  });

  it('waits three hours before the next email, then counts unread messages', async () => {
    await runHiringAlerts(after(5));
    await hiring.sendHiringMessage(world.priya.actor, world.applicationId, 'Hello', after(6));
    await hiring.sendCandidateMessage(
      world.asha,
      world.applicationId,
      'A private answer',
      after(7),
    );
    world.notices.length = 0;
    expect(await runHiringAlerts(after(60))).toEqual({ sent: 0 });
    expect(await runHiringAlerts(after(190))).toEqual({ sent: 2 });
    expect(world.notices[0]!.subject).toBe('Rolish: 1 new message');
    expect(JSON.stringify(world.notices)).not.toContain('private answer');
  });

  it('says nothing for a company on hold, or one nobody has reviewed', async () => {
    await putOnHold(world);
    expect(await runHiringAlerts(after(5))).toEqual({ sent: 0 });
    await getPool().query(
      'UPDATE companies SET held_at = NULL, hold_reason = NULL, held_by = NULL',
    );
    await getPool().query('UPDATE companies SET created_by_user_id = $1, reviewed_at = NULL', [
      world.priya.actor.userId,
    ]);
    expect(await runHiringAlerts(after(5))).toEqual({ sent: 0 });
  });

  it('one address that cannot be reached does not stop the others', async () => {
    let calls = 0;
    overridePorts({
      notify: {
        send: async () => {
          calls += 1;
          if (calls === 1) throw new Error('refused');
        },
      },
    });
    expect(await runHiringAlerts(after(5))).toEqual({ sent: 1 });
  });
});
