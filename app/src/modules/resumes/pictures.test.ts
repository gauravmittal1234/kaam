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
  getPublicResumePicture,
  getResumeSettings,
  getWebPage,
  publishWebPage,
  readStoryPicture,
  removeStoryPicture,
  saveResumeSettings,
  saveStoryPicture,
  takeDownWebPage,
} from './index';
import { NO_SHOWCASE, newStory } from './showcase';
import { NO_CONTACT } from './types';

const picture = async (width = 2400, height = 1200) =>
  new Uint8Array(
    await sharp({ create: { width, height, channels: 3, background: '#336699' } })
      .withExif({ IFD0: { Model: 'Secret Phone' } })
      .jpeg()
      .toBuffer(),
  );
let storage: MemoryStorage;
let asha: number;
let ben: number;
const publish = (userId = asha, address = 'asha-sample') =>
  publishWebPage(userId, { address, contact: NO_CONTACT, isUnreachable: true, isListed: false });
const tell = async (ids: string[], userId = asha) => {
  const now = await getResumeSettings(userId);
  const pictures = ids.map((id) => ({ id, isTall: false, caption: 'A shop' }));
  await saveResumeSettings(userId, {
    ...now,
    showcase: {
      ...NO_SHOWCASE,
      stories: [{ ...newStory('a1'), title: 'The slow desk', did: 'Moved it', pictures }],
    },
  });
};
const onPage = async () => Object.keys((await getPublicResume('asha-sample'))?.art.pictures ?? {});

beforeEach(async () => {
  await resetDatabase();
  ({ storage } = useTestPorts());
  asha = await createTestUser('asha');
  ben = await createTestUser('ben');
  await saveProfile(asha, PITCH_PROFILE, {});
  await saveProfile(ben, { ...PITCH_PROFILE, fullName: 'Ben Sample' }, {});
  storage.files.clear();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a picture in a story', () => {
  it('is drawn anew, with nothing of the phone in it, and is its owner’s alone', async () => {
    const { id, isTall } = await saveStoryPicture(asha, await picture());
    expect(isTall).toBe(false);
    const kept = await readStoryPicture(asha, id);
    const about = await sharp(kept!).metadata();
    expect(about.format).toBe('jpeg');
    expect(about.exif).toBeUndefined();
    expect(Buffer.from(kept!).includes('Secret Phone')).toBe(false);
    expect(await readStoryPicture(ben, id)).toBeNull();
    await expect(saveStoryPicture(asha, new TextEncoder().encode('hello'))).rejects.toThrow();
    expect((await saveStoryPicture(asha, await picture(800, 1600))).isTall).toBe(true);
  });

  it('is on the page only once published, and stays there as published', async () => {
    const first = await saveStoryPicture(asha, await picture());
    await publish();
    await tell([first.id]);
    expect(await getPublicResumePicture('asha-sample', first.id)).toBeNull();
    expect((await getWebPage(asha)).hasChanged).toBe(true);
    await publish();
    expect(await onPage()).toEqual([first.id]);
    expect(await getPublicResumePicture('asha-sample', first.id)).not.toBeNull();

    // A second one is private until the next time they publish.
    const second = await saveStoryPicture(asha, await picture());
    await tell([second.id]);
    expect(await getPublicResumePicture('asha-sample', second.id)).toBeNull();
    expect(await getPublicResumePicture('asha-sample', first.id)).not.toBeNull();
    await publish();
    expect(await onPage()).toEqual([second.id]);
    expect(await getPublicResumePicture('asha-sample', first.id)).toBeNull();
    // Two they keep, the PDF, and one copy for the page.
    expect(storage.files.size).toBe(4);
  });

  it('of another person is never put on a page', async () => {
    const theirs = await saveStoryPicture(ben, await picture());
    await tell([theirs.id]);
    await publish();
    expect(await onPage()).toEqual([]);
    expect(await getPublicResumePicture('asha-sample', theirs.id)).toBeNull();
  });

  it('leaves the page at once when it is removed', async () => {
    const { id } = await saveStoryPicture(asha, await picture());
    await tell([id]);
    await publish();
    await removeStoryPicture(asha, id);
    expect(await onPage()).toEqual([]);
    expect(await getPublicResumePicture('asha-sample', id)).toBeNull();
    expect(await readStoryPicture(asha, id)).toBeNull();
    expect(storage.files.size).toBe(1);
  });

  it('leaves with the page, by its owner or by staff, and stays theirs', async () => {
    const { id } = await saveStoryPicture(asha, await picture());
    await tell([id]);
    await publish();
    await takeDownWebPage(asha);
    expect(await getPublicResumePicture('asha-sample', id)).toBeNull();
    expect(storage.files.size).toBe(1);
    await publish();
    const found = await findPublicPage('asha-sample');
    await blockPublicPage(found!.pageId, { reason: 'impersonation', by: 'staff:1' });
    expect(await getPublicResumePicture('asha-sample', id)).toBeNull();
    expect(storage.files.size).toBe(1);
    expect(await readStoryPicture(asha, id)).not.toBeNull();
  });

  it('is erased with the account, every copy of it', async () => {
    const { id } = await saveStoryPicture(asha, await picture());
    await saveStoryPicture(asha, await picture());
    await tell([id]);
    await publish();
    const theirs = await saveStoryPicture(ben, await picture());
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [asha]);
    expect(await getPublicResumePicture('asha-sample', id)).toBeNull();
    const erase = eraseSteps().find(([name]) => name === 'resumes')?.[1];
    await erase?.({
      userId: asha,
      kind: 'candidate',
      email: null,
      closedAt: new Date(),
      now: new Date(),
    });
    expect(storage.files.size).toBe(1);
    expect(await readStoryPicture(ben, theirs.id)).not.toBeNull();
  });
});
