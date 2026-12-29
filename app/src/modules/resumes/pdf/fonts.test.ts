import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import * as fontkit from 'fontkit';
import { expect, it } from 'vitest';

const FOLDER = path.join(process.cwd(), 'src/modules/resumes/fonts');

// A sign borrowed from another font lets the line break inside "₹60,000", and prints "₹-60,000".
it.each(readdirSync(FOLDER).filter((file) => file.endsWith('.ttf')))(
  '%s has a rupee sign of its own',
  (file) => {
    const font = fontkit.create(readFileSync(path.join(FOLDER, file)));
    if (!('glyphForCodePoint' in font)) throw new Error('not one font');
    expect(font.hasGlyphForCodePoint(0x20b9)).toBe(true);
    const [sign, one] = [font.glyphForCodePoint(0x20b9), font.glyphForCodePoint(0x31)];
    expect(sign.advanceWidth).toBeGreaterThan(0);
    expect(sign.bbox.maxY / one.bbox.maxY).toBeCloseTo(1, 0);
  },
);
