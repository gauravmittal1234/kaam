import sharp, { type Color } from 'sharp';

/** Made-up icons for tests. */

/** A square (or not) in one colour with a white bar across its middle. */
export function pngIcon(width = 180, height = width, colour = '#1a4fd0'): Promise<Buffer> {
  const bar = Buffer.from(
    `<svg width="${width}" height="${height}"><rect y="${height * 0.4}" width="${width}" height="${height * 0.2}" fill="#fff"/></svg>`,
  );
  return sharp({ create: { width, height, channels: 4, background: colour } })
    .composite([{ input: bar }])
    .png()
    .toBuffer();
}

export function plainPng(side: number, background: Color): Promise<Buffer> {
  return sharp({ create: { width: side, height: side, channels: 4, background } })
    .png()
    .toBuffer();
}

/** An .ico file around the pictures given, as they are. */
export function icoOf(pictures: { side: number; bytes: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + pictures.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let start = head.length;
  for (const [index, { side, bytes }] of pictures.entries()) {
    const at = 6 + index * 16;
    head[at] = side % 256;
    head[at + 1] = side % 256;
    head.writeUInt32LE(bytes.length, at + 8);
    head.writeUInt32LE(start, at + 12);
    start += bytes.length;
  }
  return Buffer.concat([head, ...pictures.map(({ bytes }) => bytes)]);
}

/** The bitmap inside an .ico: red in the top half, blue in the bottom half. */
export function icoBitmap(side: number, bits = 32): Buffer {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(side, 4);
  header.writeInt32LE(side * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(bits, 14);
  const pixels = Buffer.alloc(side * side * 4);
  for (let index = 0; index < side * side; index += 1) {
    // The first rows in the file are the bottom ones; blue, green, red, alpha.
    pixels.set(index < (side * side) / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], index * 4);
  }
  return Buffer.concat([header, pixels]);
}
