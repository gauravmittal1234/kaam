import type { Sharp } from 'sharp';

/**
 * Turns an icon from outside into a picture of our own: 128 by 128, WebP, on white. The kind is
 * read from the bytes, never from what the site says, and the size is read from the header
 * before anything is decoded.
 */

export const LOGO_SIDE = 128;
export const MAX_ICON_SIDE = 2048;

export type LogoRefusal = 'not_an_image' | 'too_small' | 'too_large' | 'not_square' | 'blank';
export type LogoResult = { image: Uint8Array } | { refused: LogoRefusal };

type Source =
  { bytes: Buffer; raw?: undefined } | { bytes: Buffer; raw: { width: number; height: number } };

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const isPng = (bytes: Buffer) => bytes.subarray(0, 8).equals(PNG);
const isJpeg = (bytes: Buffer) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const isWebp = (bytes: Buffer) =>
  bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
const isIco = (bytes: Buffer) => bytes.length >= 22 && bytes.readUInt32LE(0) === 0x00010000;

/**
 * The largest picture in an .ico file: a PNG as it is, or an uncompressed 32-bit bitmap.
 * Null for the older kinds with fewer colours.
 */
function fromIco(file: Buffer): Source | null {
  const count = Math.min(file.readUInt16LE(4), 32);
  let best: { side: number; bytes: Buffer } | null = null;
  for (let index = 0; index < count; index += 1) {
    const at = 6 + index * 16;
    if (at + 16 > file.length) break;
    // A stated 0 means 256.
    const side = Math.min(file[at] || 256, file[at + 1] || 256);
    const size = file.readUInt32LE(at + 8);
    const start = file.readUInt32LE(at + 12);
    if (start + size > file.length || size < 40) continue;
    const bytes = file.subarray(start, start + size);
    if (!isPng(bytes) && bytes.readUInt16LE(14) !== 32) continue;
    if (!best || side > best.side) best = { side, bytes };
  }
  if (!best) return null;
  const { bytes } = best;
  if (isPng(bytes)) return { bytes };

  const header = bytes.readUInt32LE(0);
  const width = bytes.readInt32LE(4);
  // Twice the height: the picture, and an old mask after it that 32-bit ones do not need.
  const height = bytes.readInt32LE(8) / 2;
  const isPlain = header === 40 && bytes.readUInt32LE(16) === 0;
  if (!isPlain || !Number.isInteger(height)) return null;
  if (width < 1 || height < 1 || width > 256 || height > 256) return null;
  if (header + width * height * 4 > bytes.length) return null;
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      // Rows run from the bottom up, and colours are blue, green, red.
      const from = header + ((height - 1 - y) * width + x) * 4;
      const to = (y * width + x) * 4;
      pixels[to] = bytes[from + 2]!;
      pixels[to + 1] = bytes[from + 1]!;
      pixels[to + 2] = bytes[from]!;
      pixels[to + 3] = bytes[from + 3]!;
    }
  }
  return { bytes: pixels, raw: { width, height } };
}

function sourceOf(bytes: Buffer): Source | null {
  if (isPng(bytes) || isJpeg(bytes) || isWebp(bytes)) return { bytes };
  return isIco(bytes) ? fromIco(bytes) : null;
}

export async function makeLogo(input: Uint8Array, minSide: number): Promise<LogoResult> {
  // Loaded here and not above: without it logos stay letters, and the worker still starts.
  const { default: sharp } = await import('sharp');
  const source = sourceOf(Buffer.from(input.buffer, input.byteOffset, input.byteLength));
  if (!source) return { refused: 'not_an_image' };
  const open = (limitInputPixels: number | false = MAX_ICON_SIDE * MAX_ICON_SIDE): Sharp =>
    sharp(source.bytes, {
      limitInputPixels,
      failOn: 'error',
      ...(source.raw ? { raw: { ...source.raw, channels: 4 } } : {}),
    });
  try {
    // The header only: nothing is decoded yet.
    const { width, height } = source.raw ?? (await open(false).metadata());
    if (width > MAX_ICON_SIDE || height > MAX_ICON_SIDE) return { refused: 'too_large' };
    if (Math.min(width, height) < minSide) return { refused: 'too_small' };
    if (Math.max(width, height) > Math.min(width, height) * 1.1) return { refused: 'not_square' };
    const white = { r: 255, g: 255, b: 255 };
    const { data, info } = await open()
      .resize(LOGO_SIDE, LOGO_SIDE, { fit: 'contain', background: { ...white, alpha: 0 } })
      .flatten({ background: white })
      .toColourspace('srgb')
      .timeout({ seconds: 10 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const drawn = () =>
      sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
    // Judged by its middle: a plain tile with round corners is blank too, and so is a white
    // logo made for a dark page, which would not be seen on our white one.
    const edge = Math.round(LOGO_SIDE * 0.15);
    const side = LOGO_SIDE - edge * 2;
    const middle = await drawn()
      .extract({ left: edge, top: edge, width: side, height: side })
      .raw()
      .toBuffer();
    const { channels } = await sharp(middle, {
      raw: { width: side, height: side, channels: info.channels },
    }).stats();
    if (channels.every((channel) => channel.stdev < 4)) return { refused: 'blank' };
    return { image: await drawn().webp({ quality: 90 }).toBuffer() };
  } catch {
    // Damaged, or not what its first bytes said.
    return { refused: 'not_an_image' };
  }
}
