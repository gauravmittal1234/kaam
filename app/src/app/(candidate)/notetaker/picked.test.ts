import { beforeEach, describe, expect, it } from 'vitest';
import { indiaClock } from '@/lib/india-time';
import { addOutsideInterview } from '@/modules/interviews';
import { listNextSteps } from '@/modules/next-steps';
import { listInterviewChoices } from '@/modules/notetaker';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { likelyNow, pickedFrom } from './picked';

/** Tomorrow, 11:00 in India: an interview can only be written down for a time to come. */
const DAY_MS = 86_400_000;
const NOW = new Date(`${indiaClock(new Date(Date.now() + DAY_MS)).slice(0, 10)}T11:00:00+05:30`);
const inMinutes = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

let user: number;
const book = async (companyName: string, minutes: number, owner = user) =>
  (
    await addOutsideInterview(owner, {
      companyName,
      roleTitle: 'Product Manager',
      startsAt: indiaClock(inMinutes(minutes)).slice(0, 16),
      durationMinutes: 45,
      format: 'video',
      place: '',
      attendees: '',
      note: '',
    })
  ).interviewId;
const likely = async (now = NOW) => likelyNow(user, await listInterviewChoices(user), now);

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  user = await createTestUser('asha');
});

describe('the interview that is picked when no link says which', () => {
  it('is the only one today, and none when there are two', async () => {
    expect(await likely()).toBeNull();
    const first = await book('Lantern', 180);
    await book('Northwind', 24 * 60);
    expect(await likely()).toBe(`booked_${first}`);
    await book('Tidewater', 300);
    expect(await likely()).toBeNull();
  });

  it('is the one going on, however many there are today', async () => {
    const first = await book('Lantern', 0);
    await book('Tidewater', 300);
    expect(await likely(inMinutes(20))).toBe(`booked_${first}`);
    // Over, and two today again.
    expect(await likely(inMinutes(50))).toBeNull();
  });

  it('is never anybody else’s', async () => {
    await book('Lantern', 60, await createTestUser('ravi'));
    expect(await likely()).toBeNull();
  });
});

it('is what Home leads to, from ten minutes before', async () => {
  const id = await book('Lantern', 60);
  const step = async (now: Date) =>
    (await listNextSteps(user, { now })).find((each) => each.key === `interview-${id}`);
  const isRecorder = (href?: string) => href?.startsWith('/notetaker/record') ?? false;

  expect(isRecorder((await step(inMinutes(49)))?.href)).toBe(false);
  expect(await step(inMinutes(52))).toMatchObject({
    title: 'Lantern in 8 minutes',
    action: 'Get the recorder ready',
    href: `/notetaker/record?interview=${id}`,
    isUrgent: true,
  });
  expect((await step(inMinutes(65)))?.title).toBe('Your interview with Lantern has begun');
  expect(isRecorder((await step(inMinutes(76)))?.href)).toBe(false);
  expect(await pickedFrom(user, await listInterviewChoices(user), { interview: String(id) })).toBe(
    `booked_${id}`,
  );
});
