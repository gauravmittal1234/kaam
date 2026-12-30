import sharp from 'sharp';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import '@/worker/handlers';
import type { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { closeDb, getPool } from '@/lib/db';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { saveProfile } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { PITCH_PROFILE } from '@/test/pitch';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  blockPublicPage,
  findPublicPage,
  getPublicResume,
  getPublicResumePhoto,
  getResumeSettings,
  getWebPage,
  publishWebPage,
  readResumePhoto,
  removeWebPhoto,
  saveResumeSettings,
  saveWebPhoto,
  takeDownWebPage,
} from './index';
import { NO_CONTACT } from './types';
import { makeWebPhoto } from './web-photo';

/** Left half red, right half blue, with what a phone writes into a picture. */
const picture = async (width = 800, height = 400, orientation = 1) => {
  const half = { width: width / 2, height, channels: 3 as const };
  const right = await sharp({ create: { ...half, background: '#0000ff' } })
    .png()
    .toBuffer();
  return new Uint8Array(
    await sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
      .composite([{ input: right, left: width / 2, top: 0 }])
      .withExif({ IFD0: { Model: 'Secret Phone' } })
      .withMetadata({ orientation })
      .jpeg()
      .toBuffer(),
  );
};
const colourOf = async (photo: Uint8Array | null) => {
  const { dominant } = await sharp(photo!).stats();
  return dominant.r > dominant.b ? 'red' : 'blue';
};
const WHOLE = { x: 0, y: 0, size: 1 };
const RIGHT = { x: 0.5, y: 0, size: 1 };

let storage: MemoryStorage;
let asha: number;
const publish = () =>
  publishWebPage(asha, {
    address: 'asha-sample',
    contact: NO_CONTACT,
    isUnreachable: true,
    isListed: false,
  });
const turn = async (photo: boolean) => {
  const now = await getResumeSettings(asha);
  await saveResumeSettings(asha, { ...now, page: { ...now.page, photo } });
};
const shown = async () => (await getPublicResume('asha-sample'))?.art.photo;

beforeEach(async () => {
  await resetDatabase();
  ({ storage } = useTestPorts());
  asha = await createTestUser('asha');
  await saveProfile(asha, PITCH_PROFILE, {});
  storage.files.clear();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('the square', () => {
  it('is the part chosen, 1200 at most and never blown up, with nothing of the phone in it', async () => {
    const left = await makeWebPhoto(await picture(3000, 1500), WHOLE);
    const about = await sharp(left).metadata();
    expect(about).toMatchObject({ format: 'jpeg', width: 1200, height: 1200 });
    const small = await sharp(await makeWebPhoto(await picture(), WHOLE)).metadata();
    expect(small).toMatchObject({ width: 400, height: 400 });
    expect(about.exif).toBeUndefined();
    expect(Buffer.from(left).includes('Secret Phone')).toBe(false);
    expect(await colourOf(left)).toBe('red');
    expect(await colourOf(await makeWebPhoto(await picture(), RIGHT))).toBe('blue');
  });
  it('is cut from the picture as it stands upright', async () => {
    // Orientation 6: turned a quarter to the right, so the left half is on top.
    const input = await picture(800, 400, 6);
    expect(await colourOf(await makeWebPhoto(input, WHOLE))).toBe('red');
    expect(await colourOf(await makeWebPhoto(input, { x: 0, y: 0.5, size: 1 }))).toBe('blue');
  });
  it('refuses what is no picture, too small, or cut too near', async () => {
    const text = new TextEncoder().encode('hello');
    await expect(makeWebPhoto(text, WHOLE)).rejects.toThrow('Choose a JPEG, PNG or WebP picture.');
    await expect(makeWebPhoto(await picture(100, 100), WHOLE)).rejects.toThrow('too small');
    await expect(makeWebPhoto(await picture(), { ...WHOLE, size: 0.2 })).rejects.toThrow(
      'Zoom out',
    );
  });
});

describe('a photo on a page', () => {
  it('is there only once it is turned on and published', async () => {
    await saveWebPhoto(asha, await picture(), WHOLE);
    await publish();
    expect(await shown()).toBeNull();
    expect(await getPublicResumePhoto('asha-sample')).toBeNull();
    expect((await getWebPage(asha)).hasChanged).toBe(false);
    await turn(true);
    expect((await getWebPage(asha)).hasChanged).toBe(true);
    expect(await shown()).toBeNull();
    await publish();
    expect(await shown()).toMatch(/^\/r\/asha-sample\/photo\?v=[0-9a-f]{32}$/);
    expect(await colourOf(await getPublicResumePhoto('asha-sample'))).toBe('red');
    expect((await getWebPage(asha)).hasChanged).toBe(false);
  });

  it('stays as published until the page is updated, and leaves no file behind', async () => {
    await turn(true);
    await saveWebPhoto(asha, await picture(), WHOLE);
    await publish();
    await saveWebPhoto(asha, await picture(), RIGHT);
    expect(await colourOf(await getPublicResumePhoto('asha-sample'))).toBe('red');
    expect((await getWebPage(asha)).hasChanged).toBe(true);
    await publish();
    expect(await colourOf(await getPublicResumePhoto('asha-sample'))).toBe('blue');
    // The PDF, the photo, and the page's copy of it.
    expect(storage.files.size).toBe(3);
  });

  it('leaves the page at once when it is taken away', async () => {
    await turn(true);
    await saveWebPhoto(asha, await picture(), WHOLE);
    await publish();
    await removeWebPhoto(asha);
    expect(await shown()).toBeNull();
    expect(await getPublicResumePhoto('asha-sample')).toBeNull();
    expect(await readResumePhoto(asha, 'webPhotoKey')).toBeNull();
    expect((await getWebPage(asha)).hasChanged).toBe(false);
    expect(storage.files.size).toBe(1);
  });

  it('goes with the page, by its owner or by staff', async () => {
    await turn(true);
    await saveWebPhoto(asha, await picture(), WHOLE);
    await publish();
    await takeDownWebPage(asha);
    expect(await getPublicResumePhoto('asha-sample')).toBeNull();
    // Only the one they keep for next time.
    expect(storage.files.size).toBe(1);
    await publish();
    const found = await findPublicPage('asha-sample');
    await blockPublicPage(found!.pageId, { reason: 'impersonation', by: 'staff:1' });
    expect(await getPublicResumePhoto('asha-sample')).toBeNull();
    expect(storage.files.size).toBe(1);
  });

  it('is erased with the account', async () => {
    await turn(true);
    await saveWebPhoto(asha, await picture(), WHOLE);
    await publish();
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [asha]);
    expect(await getPublicResumePhoto('asha-sample')).toBeNull();
    const erase = eraseSteps().find(([name]) => name === 'resumes')?.[1];
    const person = { userId: asha, kind: 'candidate', email: null } as const;
    await erase?.({ ...person, closedAt: new Date(), now: new Date() });
    expect(storage.files.size).toBe(0);
  });
});
