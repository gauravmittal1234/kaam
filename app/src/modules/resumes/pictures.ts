import { randomBytes } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { isAccountOpen } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';
import { openPicture } from './photo';
import {
  loadOwnPage,
  loadPictureKeys,
  lockPerson,
  lockPictureKeys,
  storePictureKeys,
  updatePage,
} from './queries';
import { getResumeSettings, toStore } from './settings';
import { MAX_PICTURES, MAX_STORIES, pictureIdSchema, picturesIn } from './showcase';
import { photoId } from './web-photo';

/**
 * The pictures in a person's work stories. Theirs alone until they publish: the page that is up
 * has copies of its own. Which picture stands where, and what it is called, is in the settings;
 * here are only the files.
 */

/** Every place a story has for one, and a few that were just uploaded or just left a story. */
const MOST_KEPT = MAX_STORIES * MAX_PICTURES + 6;
const LONGEST_SIDE = 1600;

/** A new picture made from theirs: the place, the time and the camera do not come along. */
export async function makeStoryPicture(
  input: Uint8Array,
): Promise<{ bytes: Uint8Array; isTall: boolean }> {
  const { image, width, height } = await openPicture(input);
  try {
    const bytes = await image
      .rotate()
      .resize(LONGEST_SIDE, LONGEST_SIDE, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .jpeg({ quality: 80, mozjpeg: true })
      .timeout({ seconds: 10 })
      .toBuffer();
    return { bytes, isTall: height > width * 1.1 };
  } catch {
    throw errors.validation('That picture could not be read. Try another.');
  }
}

export async function removeFiles(keys: readonly string[]): Promise<void> {
  for (const key of keys) {
    await getPorts()
      .storage.remove(key)
      .catch((error: unknown) => {
        // Nothing points at it any more, so it can no longer be reached.
        getLogger().warn('resume_picture.file_not_removed', { err: error });
      });
  }
}

/** Keep a picture. It is in no story until the settings that name it are saved. */
export async function saveStoryPicture(
  userId: number,
  input: Uint8Array,
): Promise<{ id: string; isTall: boolean }> {
  const { bytes, isTall } = await makeStoryPicture(input);
  const settings = await getResumeSettings(userId);
  const used = new Set(picturesIn(settings.showcase));
  const id = randomBytes(16).toString('hex');
  const key = `resume-pictures/${userId}/${id}.jpg`;
  await getPorts().storage.put(key, bytes, { contentType: 'image/jpeg' });
  let left: string[];
  try {
    left = await getDb().transaction(async (tx) => {
      await lockPerson(tx, userId);
      if (!(await isAccountOpen(userId))) throw errors.unauthenticated();
      const kept = await lockPictureKeys(tx, userId);
      // At the limit, the oldest ones that are in no story make room.
      const isUsed = (each: string) => used.has(photoId(each) ?? '');
      const unused = kept.filter((each) => !isUsed(each));
      const out = unused.slice(0, Math.max(0, kept.length + 1 - MOST_KEPT));
      const next = [...kept.filter((each) => !out.includes(each)), key];
      await storePictureKeys(tx, userId, next, toStore(settings));
      await recordAudit(
        {
          actorUserId: userId,
          action: 'resume.picture_saved',
          subjectType: 'user',
          subjectId: userId,
        },
        tx,
      );
      return out;
    });
  } catch (error) {
    await removeFiles([key]);
    throw error;
  }
  await removeFiles(left);
  return { id, isTall };
}

/** Take one away. It leaves the page that is up at the same moment. */
export async function removeStoryPicture(userId: number, id: string): Promise<void> {
  if (!pictureIdSchema.safeParse(id).success) return;
  const gone = await getDb().transaction(async (tx) => {
    await lockPerson(tx, userId);
    const isIt = (key: string) => photoId(key) === id;
    const kept = await lockPictureKeys(tx, userId);
    const own = await loadOwnPage(userId, tx);
    const shown = own?.page.pictureKeys ?? [];
    const out = [...kept, ...shown].filter(isIt);
    if (out.length === 0) return [];
    if (kept.some(isIt)) {
      await storePictureKeys(
        tx,
        userId,
        kept.filter((key) => !isIt(key)),
        null,
      );
    }
    if (own && shown.some(isIt)) {
      await updatePage(tx, own.page.id, { pictureKeys: shown.filter((key) => !isIt(key)) });
    }
    await recordAudit(
      {
        actorUserId: userId,
        action: 'resume.picture_removed',
        subjectType: 'user',
        subjectId: userId,
      },
      tx,
    );
    return out;
  });
  await removeFiles(gone);
}

export async function readStoryPicture(userId: number, id: string): Promise<Uint8Array | null> {
  const key = (await loadPictureKeys(userId)).find((each) => photoId(each) === id);
  return key ? await getPorts().storage.get(key) : null;
}

/** Copies for a page that is about to go up. `from` is the picture each was made of. */
export async function copyForPage(
  userId: number,
  ids: readonly string[],
): Promise<{ key: string; from: string }[]> {
  const { storage } = getPorts();
  const kept = await loadPictureKeys(userId);
  const copies: { key: string; from: string }[] = [];
  for (const id of new Set(ids)) {
    const from = kept.find((key) => photoId(key) === id);
    const bytes = from ? await storage.get(from) : null;
    if (!from || !bytes) continue;
    const key = `resume-pages/${userId}/${randomBytes(8).toString('hex')}-${id}.jpg`;
    await storage.put(key, bytes, { contentType: 'image/jpeg' });
    copies.push({ key, from });
  }
  return copies;
}
