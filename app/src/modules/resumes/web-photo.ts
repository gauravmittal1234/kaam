import { z } from 'zod';
import { errors } from '@/lib/errors';
import { openPicture } from './photo';

/** The square a person chose, as shares of the picture as it stands upright. */
export const cropSchema = z.object({
  x: z.coerce.number().min(0).max(1),
  y: z.coerce.number().min(0).max(1),
  /** Its side, as a share of the shorter side of the picture. */
  size: z.coerce.number().min(0.05).max(1),
});
export type Crop = z.infer<typeof cropSchema>;

/** As sharp as a large screen shows it. A smaller square is not blown up. */
const SIDE = 1200;

/**
 * The square for a web resume. It is a new picture: the place, the time and the camera a phone
 * writes into a photo do not come along.
 */
export async function makeWebPhoto(input: Uint8Array, crop: Crop): Promise<Uint8Array> {
  const { image, width, height } = await openPicture(input);
  const size = Math.max(1, Math.round(crop.size * Math.min(width, height)));
  if (size < 160)
    throw errors.validation('That part of the picture is too small. Zoom out a little.');
  const place = (share: number, whole: number) =>
    Math.min(Math.max(0, Math.round(share * whole)), whole - size);
  try {
    return await image
      .rotate()
      .extract({
        left: place(crop.x, width),
        top: place(crop.y, height),
        width: size,
        height: size,
      })
      .resize(SIDE, SIDE, { withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .jpeg({ quality: 82, mozjpeg: true })
      .timeout({ seconds: 10 })
      .toBuffer();
  } catch {
    throw errors.validation('That picture could not be read. Try another.');
  }
}

/** A photo and the copy of it on a page end in the same letters, so they can be told to be one. */
export const photoId = (key: string | null): string | null =>
  /([0-9a-f]{32})\.jpg$/.exec(key ?? '')?.[1] ?? null;
