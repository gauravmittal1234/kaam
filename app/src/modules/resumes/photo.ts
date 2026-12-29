import { randomBytes } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { isAccountOpen } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';
import {
  loadOwnPage,
  loadPhotoKey,
  lockPerson,
  storePhotoKey,
  updatePage,
  type PhotoColumn,
} from './queries';

/**
 * A person's photos: one for the types of resume that carry one, on their own files and nowhere
 * else, and a square one for their page on the web. What is kept is a new picture made from
 * theirs, so the place and time a phone writes into a photo do not come along.
 */
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const [WIDTH, HEIGHT] = [480, 640];
const MAX_PIXELS = 50_000_000;

/** A picture somebody sent, once it is known to be one, and its size when it stands upright. */
export async function openPicture(input: Uint8Array) {
  const { default: sharp } = await import('sharp');
  const image = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
  const about = await image.metadata().catch(() => null);
  if (!about || !['jpeg', 'png', 'webp'].includes(about.format)) {
    throw errors.validation('Choose a JPEG, PNG or WebP picture.');
  }
  if (Math.min(about.width, about.height) < 200) {
    throw errors.validation('That picture is too small. Choose a larger one.');
  }
  const isOnItsSide = (about.orientation ?? 1) >= 5;
  return {
    image,
    width: isOnItsSide ? about.height : about.width,
    height: isOnItsSide ? about.width : about.height,
  };
}

export async function makePhoto(input: Uint8Array): Promise<Uint8Array> {
  const { image } = await openPicture(input);
  try {
    return await image
      .rotate()
      .resize(WIDTH, HEIGHT, { fit: 'cover', position: 'attention' })
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .jpeg({ quality: 86 })
      .timeout({ seconds: 10 })
      .toBuffer();
  } catch {
    throw errors.validation('That picture could not be read. Try another.');
  }
}

export const hasPhoto = async (userId: number) =>
  (await loadPhotoKey(userId, 'photoKey')) !== null;

export async function readPhoto(
  userId: number,
  column: PhotoColumn = 'photoKey',
): Promise<Uint8Array | null> {
  const key = await loadPhotoKey(userId, column);
  return key ? await getPorts().storage.get(key) : null;
}

/**
 * Keep a new photo, or with null take the present one away. A photo for the web that is taken away
 * leaves the page that is up at the same moment.
 */
export async function savePhoto(
  userId: number,
  photo: Uint8Array | null,
  /** The settings to begin with, for someone who never changed any. */
  settings: unknown,
  column: PhotoColumn = 'photoKey',
): Promise<void> {
  const { storage } = getPorts();
  const isWeb = column === 'webPhotoKey';
  const key = photo
    ? `resume-photos/${userId}/${isWeb ? 'web-' : ''}${randomBytes(16).toString('hex')}.jpg`
    : null;
  if (key && photo) await storage.put(key, photo, { contentType: 'image/jpeg' });
  const discard = async (old: string | null) => {
    if (!old) return;
    await storage.remove(old).catch((error: unknown) => {
      getLogger().warn('resume_photo.file_not_removed', { err: error });
    });
  };
  let replaced: (string | null)[];
  try {
    replaced = await getDb().transaction(async (tx) => {
      await lockPerson(tx, userId);
      if (!(await isAccountOpen(userId))) throw errors.unauthenticated();
      const before = await storePhotoKey(tx, userId, column, key, settings);
      const own = isWeb && !key ? await loadOwnPage(userId, tx) : null;
      if (own?.page.photoKey) await updatePage(tx, own.page.id, { photoKey: null });
      await recordAudit(
        {
          actorUserId: userId,
          action: `resume.${isWeb ? 'web_' : ''}photo_${key ? 'saved' : 'removed'}`,
          subjectType: 'user',
          subjectId: userId,
        },
        tx,
      );
      return [before, own?.page.photoKey ?? null];
    });
  } catch (error) {
    await discard(key);
    throw error;
  }
  for (const old of replaced) await discard(old);
}
