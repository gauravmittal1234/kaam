import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb } from '@/lib/db';
import { book, makeInsiderWorld } from '@/modules/insiders/testing';
import { recordAndFinish } from '@/modules/notetaker/testing';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { getOpenings } from './index';

const serverWith = (values: Record<string, string>) => {
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  resetConfig();
};
const STORE = 'https://chromewebstore.google.com/detail/example';

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
});
afterAll(() => closeDb());

describe('what is open for somebody with nothing there', () => {
  it('is neither part while payments and the AI are off', async () => {
    const asha = await createTestUser('asha');
    serverWith({ PAYMENTS_ADAPTER: 'off', LLM_ADAPTER: 'off' });
    expect(await getOpenings(asha)).toEqual({ insiders: false, interviewNotes: false });
  });

  it('opens each by itself once its switch is on', async () => {
    const asha = await createTestUser('asha');
    serverWith({ PAYMENTS_ADAPTER: 'fake', LLM_ADAPTER: 'off' });
    expect(await getOpenings(asha)).toEqual({ insiders: true, interviewNotes: false });
    // Recording works from the page itself, so no store address is needed.
    serverWith({ PAYMENTS_ADAPTER: 'off', LLM_ADAPTER: 'fake' });
    expect(await getOpenings(asha)).toEqual({ insiders: false, interviewNotes: true });
    // In the store, but with no AI nothing could be written up.
    serverWith({ LLM_ADAPTER: 'off', RECORDER_STORE_URL: STORE });
    expect((await getOpenings(asha)).interviewNotes).toBe(false);
  });
});

describe('somebody who already has something there keeps the way in', () => {
  it('for insiders, and for either side of a session', async () => {
    const world = await makeInsiderWorld();
    await book(world, world.asha);
    const stranger = await createTestUser('stranger');
    serverWith({ PAYMENTS_ADAPTER: 'off' });
    expect((await getOpenings(world.ira)).insiders).toBe(true);
    expect((await getOpenings(world.asha)).insiders).toBe(true);
    expect((await getOpenings(stranger)).insiders).toBe(false);
  });

  it('for a recording', async () => {
    const asha = await createTestUser('asha');
    await recordAndFinish(asha);
    expect((await getOpenings(asha)).interviewNotes).toBe(true);
  });
});

it('refuses a hiring account, and is asked by candidate screens alone', async () => {
  const priya = await createTestUser('priya', 'hiring');
  serverWith({ PAYMENTS_ADAPTER: 'off' });
  await expect(getOpenings(priya)).rejects.toMatchObject({ code: 'forbidden' });

  const src = path.resolve(process.cwd(), 'src');
  const files = (at: string): string[] =>
    statSync(at).isDirectory()
      ? readdirSync(at).flatMap((name) => files(path.join(at, name)))
      : /(?<!\.test)\.tsx?$/.test(at)
        ? [at]
        : [];
  const callers = files(src)
    .filter((file) => readFileSync(file, 'utf8').includes("'@/modules/openings'"))
    .map((file) => path.relative(src, file));
  expect(callers.length).toBeGreaterThan(5);
  expect(
    callers.filter(
      (file) =>
        !file.startsWith('app/(candidate') && file !== 'components/shell/CandidateFrame.tsx',
    ),
  ).toEqual([]);
});
