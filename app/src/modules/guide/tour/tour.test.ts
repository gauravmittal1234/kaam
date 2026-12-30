import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/worker/handlers';
import { closeDb } from '@/lib/db';
import type { AccountKind } from '@/lib/db/schema';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { loadUser } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import {
  beginTour,
  candidateFactsOf,
  endTour,
  getTour,
  getTourCounts,
  goToStop,
  hiringFactsOf,
  listTips,
} from '../index';
import { TIPS } from '../tips';
import { loadMarks } from '../queries';
import { LAST, minutesOf, tourStops, WELCOME } from './stops';

const DAY = 86_400_000;

beforeEach(() => resetDatabase());
afterEach(() => resetPorts());
afterAll(() => closeDb());

const view = async (
  id: number,
  extra: { now?: Date; findJob?: () => Promise<number | null> } = {},
) => getTour(await loadUser(id), { facts: candidateFactsOf(id), ...extra });
const person = (id: number, kind: AccountKind = 'candidate') => ({ id, kind });

describe('the stops', () => {
  it.each(['candidate', 'hiring'] as const)('are few, short and lead somewhere: %s', (side) => {
    const stops = tourStops(side);
    expect(stops.length).toBeGreaterThanOrEqual(side === 'candidate' ? 6 : 5);
    expect(stops.length).toBeLessThanOrEqual(side === 'candidate' ? 8 : 7);
    expect(new Set(stops.map((stop) => stop.id)).size).toBe(stops.length);
    for (const stop of stops) {
      expect(stop.id).toMatch(/^[a-z0-9-]{2,40}$/);
      expect([WELCOME, LAST]).not.toContain(stop.id);
      expect(stop.title.split(' ').length, stop.title).toBeLessThanOrEqual(8);
      expect(stop.text.split(' ').length, stop.text).toBeLessThanOrEqual(30);
      expect(`${stop.title} ${stop.text}`).not.toMatch(/—|\bCV\b/);
      expect(stop.anchors.length).toBeGreaterThan(0);
      for (const tip of stop.tips ?? []) expect(TIPS.map(({ id }) => id)).toContain(tip);
      for (const job of [null, 7]) expect(stop.href(job)).toMatch(/^\//);
    }
  });

  it('say how long it takes from how many there are', () => {
    expect([minutesOf(1), minutesOf(8), minutesOf(12)]).toEqual([1, 2, 3]);
  });
});

describe('the tour of a person', () => {
  it('is offered to a new account, and not to one that has been here a while', async () => {
    const id = await createTestUser('new');
    expect(await view(id)).toMatchObject({ state: 'offer', isSetUp: false, jobId: null });
    expect((await view(id, { now: new Date(Date.now() + 90 * DAY) })).state).toBe('rest');
  });

  it('goes on where they were, on any device, and asks for a job only then', async () => {
    const id = await createTestUser('walks');
    await beginTour(person(id));
    expect(await view(id, { findJob: async () => 42 })).toMatchObject({
      state: 'running',
      stop: 'jobs',
      jobId: 42,
    });
    await goToStop(person(id), 'send');
    expect(await view(id)).toMatchObject({ state: 'running', stop: 'send' });
  });

  it('never comes back by itself once it was closed or finished', async () => {
    const [no, half, whole] = [
      await createTestUser('no'),
      await createTestUser('half'),
      await createTestUser('whole'),
    ];
    await endTour(person(no), WELCOME);
    await beginTour(person(half));
    await goToStop(person(half), 'why');
    await endTour(person(half), 'why');
    await beginTour(person(whole));
    await goToStop(person(whole), LAST);
    await endTour(person(whole), LAST);
    for (const id of [no, half, whole]) expect((await view(id)).state).toBe('rest');
    // A step still on its way from another tab does not revive it.
    await goToStop(person(half), 'pitch');
    expect((await view(half)).state).toBe('rest');
    // Asked for, it starts again, also for somebody who had said no.
    await beginTour(person(no));
    expect((await view(no)).state).toBe('running');
  });

  it('marks a tip that says the same as seen, and no other', async () => {
    const id = await createTestUser('tips');
    await beginTour(person(id));
    expect([...(await loadMarks(id))]).toHaveLength(1);
    await goToStop(person(id), 'why');
    await goToStop(person(id), 'pitch');
    expect([...(await loadMarks(id))]).toHaveLength(2);
    const tips = await listTips(await loadUser(id), candidateFactsOf(id));
    expect(tips.map((tip) => tip.id)).not.toContain('job-score');
  });

  it('refuses a stop that is not one of theirs', async () => {
    const id = await createTestUser('odd');
    await beginTour(person(id));
    for (const stop of ['compare', '', 5, null, "x'; drop"]) {
      await expect(goToStop(person(id), stop)).rejects.toThrow('no such stop');
    }
    expect((await view(id)).stop).toBe('jobs');
  });

  it('works for a hiring team with no company yet', async () => {
    const id = await createTestUser('team', 'hiring');
    const tour = await getTour(await loadUser(id), { facts: hiringFactsOf(null) });
    expect(tour).toMatchObject({ side: 'hiring', state: 'offer', isSetUp: false });
  });
});

describe('what staff see', () => {
  it('counts each person once, and only where they gave up', async () => {
    const ids = await Promise.all(['a', 'b', 'c', 'd'].map((name) => createTestUser(name)));
    const [a, b, c, d] = ids as [number, number, number, number];
    await endTour(person(a), WELCOME);
    await beginTour(person(b));
    await endTour(person(b), 'jobs');
    // Finished, then started once more and closed: that is still one who finished.
    await beginTour(person(c));
    await endTour(person(c), LAST);
    await beginTour(person(c));
    await endTour(person(c), 'jobs');
    await beginTour(person(d));
    const [candidates, hiring] = await getTourCounts();
    expect(candidates).toEqual({
      side: 'candidate',
      started: 3,
      finished: 1,
      closedAt: [
        { title: 'Not now, at the welcome', people: 1 },
        { title: `1. ${tourStops('candidate')[0]!.title}`, people: 1 },
      ],
    });
    expect(hiring).toEqual({ side: 'hiring', started: 0, finished: 0, closedAt: [] });
  });
});
