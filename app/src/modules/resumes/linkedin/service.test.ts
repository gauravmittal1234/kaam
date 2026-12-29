import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fixtures from '../../../../e2e/fixtures/llm.json';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { closeDb } from '@/lib/db';
import { getPorts } from '@/ports/registry';
import { setUpApplicationWorld } from '@/test/applications';
import { getResumeSource } from '../settings';
import { getMakeover, saveMakeoverChoices, writeMakeover } from './service';
import { NO_CHOICES, RUNS_PER_DAY, type Wanted } from './types';
import { TASK } from './write';

const NOW = new Date('2026-12-30T07:00:00Z');
const WANTED: Wanted = { roles: ['Senior Product Manager'], places: [] };
const ASKS = { wanted: WANTED, demand: { jobs: 0, skills: [] } };
let userId: number;
let llm: FakeLlm;

beforeEach(async () => {
  userId = (await setUpApplicationWorld()).asha;
  llm = getPorts().llm as FakeLlm;
  llm.requests.length = 0;
  llm.answer(TASK, () => fixtures[TASK]);
});
afterAll(() => closeDb());

const read = async (wanted = WANTED, now = NOW) =>
  getMakeover(userId, (await getResumeSource(userId))!, wanted, now);

describe('the saved LinkedIn page', () => {
  it('is there without the AI, and remembers edits and ticks', async () => {
    expect(await read()).toMatchObject({ written: null, runsLeft: RUNS_PER_DAY, isOld: false });
    await saveMakeoverChoices(userId, { ...NO_CHOICES, headlineText: 'Mine', done: ['headline'] });
    expect((await read()).choices).toMatchObject({ headlineText: 'Mine', done: ['headline'] });
    expect(llm.requests).toHaveLength(0);
  });

  it('refuses a text that LinkedIn has no room for', async () => {
    await expect(
      saveMakeoverChoices(userId, { ...NO_CHOICES, headlineText: 'x'.repeat(221) }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('asks once, keeps ticks, clears edits, and says when the profile or the wish has changed', async () => {
    await saveMakeoverChoices(userId, {
      ...NO_CHOICES,
      headlineText: 'Mine',
      nowHeadline: 'Old',
      done: ['photo'],
    });
    const made = await writeMakeover(userId, ASKS, NOW);
    expect(llm.requests).toHaveLength(1);
    expect(made.choices).toMatchObject({ headlineText: null, nowHeadline: 'Old', done: ['photo'] });
    expect(JSON.stringify(made.written)).not.toMatch(/Award|300%|national|90 account/);
    expect(made.runsLeft).toBe(RUNS_PER_DAY - 1);
    expect((await read()).isOld).toBe(false);
    expect((await read({ roles: ['Designer'], places: [] })).isOld).toBe(true);
  });

  it('stops at the daily limit, even for presses at once, and starts anew the next day', async () => {
    const all = await Promise.allSettled(
      Array.from({ length: RUNS_PER_DAY + 2 }, () => writeMakeover(userId, ASKS, NOW)),
    );
    expect(all.filter(({ status }) => status === 'fulfilled')).toHaveLength(RUNS_PER_DAY);
    expect(llm.requests).toHaveLength(RUNS_PER_DAY);
    expect((await read()).runsLeft).toBe(0);
    const tomorrow = new Date(NOW.getTime() + 24 * 3_600_000);
    expect((await read(WANTED, tomorrow)).runsLeft).toBe(RUNS_PER_DAY);
    await expect(writeMakeover(userId, ASKS, tomorrow)).resolves.toBeTruthy();
  });
});
