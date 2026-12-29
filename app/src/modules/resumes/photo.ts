import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { isAccountOpen } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';
import { lockPerson, storePhotoKey } from './queries';
import { resumeSettings } from './schema';

/**
 * The person's photo, for the types that carry one. It goes on their own files and nowhere else:
 * a public page is never given it. What is kept is a new picture made from theirs, so the place
 * and time a phone writes into a photo do not come along.
 */
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const [WIDTH, HEIGHT] = [480, 640];
const MAX_PIXELS = 50_000_000;

export async function makePhoto(input: Uint8Array): Promise<Uint8Array> {
  const { default: sharp } = await import('sharp');
  const refuse = (text: string) => errors.validation(text);
  const image = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
  const about = await image.metadata().catch(() => null);
  if (!about || !['jpeg', 'png', 'webp'].includes(about.format)) {
    throw refuse('Choose a JPEG, PNG or WebP picture.');
  }
  if (Math.min(about.width, about.height) < 200) {
    throw refuse('That picture is too small to print. Choose a larger one.');
  }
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
    throw refuse('That picture could not be read. Try another.');
  }
}

async function loadPhotoKey(userId: number): Promise<string | null> {
  const [row] = await getDb()
    .select({ key: resumeSettings.photoKey })
    .from(resumeSettings)
    .where(eq(resumeSettings.userId, userId))
    .limit(1);
  return row?.key ?? null;
}
export const hasPhoto = async (userId: number) => (await loadPhotoKey(userId)) !== null;

export async function readPhoto(userId: number): Promise<Uint8Array | null> {
  const key = await loadPhotoKey(userId);
  return key ? await getPorts().storage.get(key) : null;
}

/** Keep a new photo, or with null take the present one away. */
export async function savePhoto(
  userId: number,
  photo: Uint8Array | null,
  /** The settings to begin with, for someone who never changed any. */
  settings: unknown,
): Promise<void> {
  const { storage } = getPorts();
  const key = photo ? `resume-photos/${userId}/${randomBytes(16).toString('hex')}.jpg` : null;
  if (key && photo) await storage.put(key, photo, { contentType: 'image/jpeg' });
  const discard = async (old: string | null) => {
    if (!old) return;
    await storage.remove(old).catch((error: unknown) => {
      getLogger().warn('resume_photo.file_not_removed', { err: error });
    });
  };
  let replaced: string | null;
  try {
    replaced = await getDb().transaction(async (tx) => {
      await lockPerson(tx, userId);
      if (!(await isAccountOpen(userId))) throw errors.unauthenticated();
      const before = await storePhotoKey(tx, userId, key, settings);
      await recordAudit(
        {
          actorUserId: userId,
          action: key ? 'resume.photo_saved' : 'resume.photo_removed',
          subjectType: 'user',
          subjectId: userId,
        },
        tx,
      );
      return before;
    });
  } catch (error) {
    await discard(key);
    throw error;
  }
  await discard(replaced);
}
