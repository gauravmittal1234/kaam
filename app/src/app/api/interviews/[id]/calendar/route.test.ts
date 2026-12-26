import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeDb } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { addOutsideInterview } from '@/modules/interviews';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addHiringUser, loadUser } from '@/test/hiring';
import { createTestUser } from '@/test/users';

let signedIn: User | null = null;
vi.mock('@/lib/auth', async (original) => ({
  ...(await original<object>()),
  requireUser: async () => {
    if (!signedIn) throw errors.unauthenticated();
    return signedIn;
  },
}));
const { GET } = await import('./route');

const get = (id: string | number) =>
  GET(new Request(`http://localhost:3100/api/interviews/${id}/calendar`), {
    params: Promise.resolve({ id: String(id) }),
  });

let interviewId: number;
beforeEach(async () => {
  await resetDatabase();
  signedIn = await loadUser(await createTestUser('asha'));
  ({ interviewId } = await addOutsideInterview(
    signedIn.id,
    {
      companyName: 'Orchard Labs (fictional)',
      roleTitle: 'Product Manager',
      startsAt: '2027-01-05T16:00',
      durationMinutes: 60,
      format: 'phone',
      place: '',
      attendees: '',
      note: '',
    },
    { now: new Date('2026-12-26T07:00:00Z') },
  ));
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

it('downloads as a calendar file that no shared cache keeps', async () => {
  const response = await get(interviewId);
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8');
  expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="interview.ics"');
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  expect(await response.text()).toContain('DTSTART;TZID=Asia/Kolkata:20270105T160000');
});

it('is for its owner only', async () => {
  signedIn = await loadUser(await createTestUser('bela'));
  expect((await get(interviewId)).status).toBe(404);
  signedIn = await addHiringUser('unverified');
  expect((await get(interviewId)).status).toBe(403);
  signedIn = null;
  expect((await get(interviewId)).status).toBe(401);
});

it.each(['0', 'abc', '99999999999'])('answers 404 for %s', async (id) => {
  expect((await get(id)).status).toBe(404);
});
