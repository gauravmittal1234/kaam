import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import {
  addOutsideInterview,
  listOwnInterviews,
  removeOutsideInterview,
  updateOutsideInterview,
} from '@/modules/interviews';
import { listNextSteps } from '@/modules/next-steps';
import { setStage } from '@/modules/outreach';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts, overridePorts, resetPorts } from '@/ports/registry';
import { createTestUser } from '@/test/users';
import { type OutreachWorld, sendPitch, setUpOutreachWorld } from '@/test/outreach';
import { clearReminder, getReminder, listChoices, runReminders, setReminder } from './index';
import { momentFor, morningBefore } from './when';

// Saturday 26 December 2026, 11:30 in India.
const NOW = new Date('2026-12-26T06:00:00Z');
const nine = (day: string) => new Date(`${day}T03:30:00Z`);

describe('when a reminder comes', () => {
  it('is nine in the morning in India on the day that was chosen', () => {
    const at = (choice: Parameters<typeof momentFor>[0], rest = {}) =>
      momentFor(choice, { now: NOW, ...rest });
    expect(at('tomorrow')).toEqual(nine('2026-12-27'));
    expect(at('three_days')).toEqual(nine('2026-12-29'));
    expect(at('next_week')).toEqual(nine('2027-01-02'));
    expect(at('date', { day: '2027-02-01' })).toEqual(nine('2027-02-01'));
    // Late in the evening in India it is still the same day there.
    expect(momentFor('tomorrow', { now: new Date('2026-12-26T18:00:00Z') })).toEqual(
      nine('2026-12-27'),
    );
    expect(momentFor('tomorrow', { now: new Date('2026-12-26T19:00:00Z') })).toEqual(
      nine('2026-12-28'),
    );
  });

  it('cannot be today, in the past, over a year away or a day that is not one', () => {
    for (const day of ['2026-12-26', '2026-01-01', '2028-01-01', '2027-02-30', 'soon', ''])
      expect(momentFor('date', { now: NOW, day })).toBeNull();
    expect(momentFor('before_interview', { now: NOW })).toBeNull();
    // An interview tomorrow: the morning before it has passed.
    expect(morningBefore(new Date('2026-12-27T06:00:00Z'), NOW)).toBeNull();
  });
});

describe('reminders', () => {
  let world: OutreachWorld;
  const due = nine('2026-12-27');
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    await sendPitch(world, NOW);
    world.notices.length = 0;
  });
  afterEach(() => resetPorts());
  afterAll(() => closeDb());

  const set = (input: object, now = NOW) => setReminder(world.asha, world.pitchId, input, { now });
  const get = (now = NOW) => getReminder(world.asha, world.pitchId, { now });
  const interviewOn = (startsAt: string) => ({
    pitchId: world.pitchId,
    companyName: 'Tidewater',
    roleTitle: 'PM',
    startsAt,
    durationMinutes: 30,
    format: 'video',
    place: '',
    attendees: '',
    note: '',
  });

  it('sends one email that names nobody, and shows in the app until it is done', async () => {
    await set({ choice: 'tomorrow', note: '  Call Priya\nat Tidewater ' });
    expect(await runReminders({ now: new Date(due.getTime() - 1000) })).toBe(0);
    expect((await listNextSteps(world.asha, { now: NOW })).map((step) => step.key)).not.toContain(
      `reminder-${world.pitchId}`,
    );
    const [one, two] = await Promise.all([runReminders({ now: due }), runReminders({ now: due })]);
    expect(one + two).toBe(1);
    expect(await runReminders({ now: due })).toBe(0);
    expect(world.notices).toHaveLength(1);
    const mail = JSON.stringify(world.notices[0]);
    expect(mail).toContain(`/tracker/${world.pitchId}`);
    expect(mail).toContain('Your note is there.');
    expect(mail).not.toMatch(/Priya|Tidewater|Product Manager/);

    expect(await get(due)).toMatchObject({ isDue: true, note: 'Call Priya at Tidewater' });
    const steps = await listNextSteps(world.asha, { now: due });
    expect(steps.find((step) => step.key === `reminder-${world.pitchId}`)?.when).toBe(
      'Call Priya at Tidewater',
    );
    await clearReminder(world.asha, world.pitchId, { now: due });
    expect(await get(due)).toBeNull();
  });

  it('keeps one for each application: a new one takes the place of the old', async () => {
    await set({ choice: 'tomorrow' });
    await set({ choice: 'date', day: '2027-01-15' });
    expect((await get())?.remindAt).toEqual(nine('2027-01-15'));
    expect(await runReminders({ now: due })).toBe(0);
  });

  it('is cleared when the application ends, and cannot be set after', async () => {
    await set({ choice: 'tomorrow' });
    await setStage(world.asha, world.pitchId, 'closed', { now: NOW });
    expect(await runReminders({ now: due })).toBe(0);
    expect(world.notices).toHaveLength(0);
    expect(await get(due)).toBeNull();
    await expect(set({ choice: 'tomorrow' })).rejects.toThrow('ended');
  });

  it('moves with the interview it is for, and goes when that is called off', async () => {
    expect(
      (await listChoices(world.asha, world.pitchId, { now: NOW })).map((c) => c.choice),
    ).toEqual(['tomorrow', 'three_days', 'next_week', 'date']);
    await expect(set({ choice: 'before_interview' })).rejects.toThrow('no booked interview');
    const { interviewId } = await addOutsideInterview(world.asha, interviewOn('2026-12-31T11:00'), {
      now: NOW,
    });
    expect(
      (await listChoices(world.asha, world.pitchId, { now: NOW })).find(
        (each) => each.choice === 'before_interview',
      )?.day,
    ).toBe('Wed 30 Dec 2026');
    await set({ choice: 'before_interview' });
    expect((await get())?.remindAt).toEqual(nine('2026-12-30'));

    await updateOutsideInterview(world.asha, interviewId, interviewOn('2027-01-05T11:00'), {
      now: NOW,
    });
    expect(await runReminders({ now: nine('2026-12-30') })).toBe(0);
    expect((await get())?.remindAt).toEqual(nine('2027-01-04'));

    await removeOutsideInterview(world.asha, interviewId);
    expect(await listOwnInterviews(world.asha, { now: NOW })).toHaveLength(0);
    expect(await runReminders({ now: nine('2027-01-04') })).toBe(0);
    expect(await get()).toBeNull();
    expect(world.notices).toHaveLength(0);
  });

  it('tries again after a plain failure, and not when the email may have gone', async () => {
    const real = getPorts().notify;
    let failure: Error | null = new Error('down');
    overridePorts({
      notify: {
        send: async (notice: Parameters<typeof real.send>[0]) => {
          if (failure) throw failure;
          return real.send(notice);
        },
      } as typeof real,
    });
    await set({ choice: 'tomorrow' });
    expect(await runReminders({ now: due })).toBe(0);
    failure = null;
    expect(await runReminders({ now: due })).toBe(1);
    await set({ choice: 'tomorrow' });
    failure = new NoticeInDoubt();
    expect(await runReminders({ now: due })).toBe(0);
    failure = null;
    expect(await runReminders({ now: due })).toBe(0);
  });

  it('belongs to one person, and refuses what makes no sense', async () => {
    const other = await createTestUser('ravi');
    await expect(
      setReminder(other, world.pitchId, { choice: 'tomorrow' }, { now: NOW }),
    ).rejects.toThrow('not found');
    await set({ choice: 'tomorrow' });
    await clearReminder(other, world.pitchId);
    expect(await get()).not.toBeNull();
    for (const input of [{}, { choice: 'never' }, { choice: 'date', day: '2020-01-01' }, null])
      await expect(set(input as object)).rejects.toThrow('Choose');
    await expect(set({ choice: 'tomorrow', note: 'x'.repeat(201) })).rejects.toThrow('under 200');
    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM reminders');
    expect(rows[0].n).toBe(1);
  });
});
