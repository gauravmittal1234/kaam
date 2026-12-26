import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { eventKinds, sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { addCandidate } from '@/test/pitch';

let signedIn: Pick<User, 'id' | 'kind'> | null = null;
vi.mock('@/lib/auth', () => ({
  requireRole: async (kind: string) => {
    if (!signedIn) throw errors.unauthenticated();
    if (signedIn.kind !== kind) throw errors.forbidden();
    return signedIn;
  },
}));

const { POST } = await import('./route');

let world: OutreachWorld;
beforeEach(async () => {
  world = await setUpOutreachWorld();
  await sendPitch(world, new Date('2026-12-26T06:00:00Z'));
  signedIn = { id: world.asha, kind: 'candidate' };
});
afterAll(() => closeDb());

const post = (id: string, channel: string, origin: string | null = 'http://localhost:3100') =>
  POST(
    new Request(`http://localhost:3100/api/pitches/${id}/opened/${channel}`, {
      method: 'POST',
      headers: { host: 'localhost:3100', ...(origin ? { origin } : {}) },
    }),
    { params: Promise.resolve({ id, channel }) },
  );

describe('POST /api/pitches/:id/opened/:channel', () => {
  it('records both channels when both are pressed at the same moment', async () => {
    const id = String(world.pitchId);
    const answers = await Promise.all([post(id, 'linkedin'), post(id, 'whatsapp')]);
    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    expect(await eventKinds(world.pitchId)).toEqual(
      expect.arrayContaining(['opened_linkedin', 'opened_whatsapp']),
    );
  });

  it('refuses anything that is not a channel, a pitch id or this site, and records nothing', async () => {
    const before = await eventKinds(world.pitchId);
    const id = String(world.pitchId);
    expect((await post(id, 'telegram')).status).toBe(404);
    expect((await post(id, '+919999999999')).status).toBe(404);
    expect((await post('1 OR 1=1', 'linkedin')).status).toBe(404);
    expect((await post(id, 'linkedin', 'https://elsewhere.example')).status).toBe(403);
    expect((await post(id, 'linkedin', null)).status).toBe(403);
    expect(await eventKinds(world.pitchId)).toEqual(before);
  });

  it('does nothing for another candidate, a hiring user or someone signed out', async () => {
    const before = await eventKinds(world.pitchId);
    const id = String(world.pitchId);
    signedIn = { id: await addCandidate('other'), kind: 'candidate' };
    expect((await post(id, 'whatsapp')).status).toBe(404);
    signedIn = { id: world.asha, kind: 'hiring' };
    expect((await post(id, 'whatsapp')).status).toBe(403);
    signedIn = null;
    expect((await post(id, 'whatsapp')).status).toBe(401);
    expect(await eventKinds(world.pitchId)).toEqual(before);
  });
});
