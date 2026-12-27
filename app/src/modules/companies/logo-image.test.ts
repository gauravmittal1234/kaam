import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { icoBitmap, icoOf, plainPng, pngIcon } from '@/test/icons';
import { makeLogo } from './logo-image';

const made = async (input: Uint8Array, minSide = 48) => {
  const result = await makeLogo(input, minSide);
  if (!('image' in result)) throw new Error(`Refused: ${result.refused}`);
  return Buffer.from(result.image);
};

describe('making a logo', () => {
  it('draws a new 128 by 128 WebP with none of the original left', async () => {
    const original = await sharp(await pngIcon())
      .withExif({ IFD0: { Copyright: 'secret-marker' } })
      .png()
      .toBuffer();
    const image = await made(original);
    expect(await sharp(image).metadata()).toMatchObject({
      format: 'webp',
      width: 128,
      height: 128,
    });
    expect((await sharp(image).metadata()).exif).toBeUndefined();
    expect(image.byteLength).toBeLessThan(65_536);
  });

  it('puts a see-through icon on white', async () => {
    const ring = Buffer.from(
      '<svg width="100" height="100"><circle cx="50" cy="50" r="30" fill="#000"/></svg>',
    );
    const image = await made(await sharp(ring).png().toBuffer());
    const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(3);
    expect(data[0]).toBeGreaterThan(250);
  });

  it('reads the largest picture of an .ico, a PNG or a bitmap the right way up', async () => {
    await made(
      icoOf([
        { side: 16, bytes: await pngIcon(16) },
        { side: 256, bytes: await pngIcon(256) },
      ]),
    );
    const { data } = await sharp(await made(icoOf([{ side: 32, bytes: icoBitmap(32) }]), 32))
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => [...data.subarray((y * 128 + x) * 3).subarray(0, 3)];
    expect(pixel(64, 10)[0]).toBeGreaterThan(200);
    expect(pixel(64, 10)[2]).toBeLessThan(60);
    expect(pixel(64, 118)[2]).toBeGreaterThan(200);
  });

  it.each([
    [
      'an SVG',
      async () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'not_an_image',
    ],
    ['a web page', async () => Buffer.from('<!doctype html><p>Not found'), 'not_an_image'],
    ['nothing', async () => Buffer.alloc(0), 'not_an_image'],
    ['a cut-off file', async () => (await pngIcon()).subarray(0, 60), 'not_an_image'],
    ['a small one', () => pngIcon(47), 'too_small'],
    ['a huge one', () => pngIcon(2049), 'too_large'],
    ['a wide one', () => pngIcon(200, 100), 'not_square'],
    ['one colour', () => plainPng(180, '#1a4fd0'), 'blank'],
    ['a see-through one', () => plainPng(180, { r: 0, g: 0, b: 0, alpha: 0 }), 'blank'],
    [
      'an .ico with few colours',
      async () => icoOf([{ side: 64, bytes: icoBitmap(64, 8) }]),
      'not_an_image',
    ],
    [
      'an .ico that points outside itself',
      async () => icoOf([{ side: 64, bytes: icoBitmap(64) }]).subarray(0, 500),
      'not_an_image',
    ],
  ])('refuses %s', async (_name, input, refused) => {
    expect(await makeLogo(await input(), 48)).toEqual({ refused });
  });

  it('refuses a small file that would unfold into a huge picture, from its header', async () => {
    const bomb = await sharp({
      create: { width: 12_000, height: 12_000, channels: 3, background: '#123456' },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    expect(await makeLogo(bomb, 48)).toEqual({ refused: 'too_large' });
  });

  it('refuses a plain tile with round corners and a white logo on nothing', async () => {
    const draw = (inside: string) =>
      sharp(Buffer.from(`<svg width="180" height="180">${inside}</svg>`))
        .png()
        .toBuffer();
    const tile = await draw('<rect width="180" height="180" rx="40" fill="#0a7"/>');
    const white = await draw('<circle cx="90" cy="90" r="50" fill="#fff"/>');
    expect(await makeLogo(tile, 48)).toEqual({ refused: 'blank' });
    expect(await makeLogo(white, 48)).toEqual({ refused: 'blank' });
  });
});
