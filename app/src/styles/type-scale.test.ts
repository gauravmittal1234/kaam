import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** The sizes in tokens.css, plus the large ones used once on a screen. 44 is the first screen's line, 64
 * the clock of a recording, read from across a desk. */
const SIZES = new Set([11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 44, 64]);
/** Pages people outside Rolish read as a document. They have a reading scale of their own. */
const OWN_SCALE = [
  '/p/[token]/',
  'web-resume',
  '/fit-page.module.css',
  // Part of the website, whose sizes are in site/site.css.
  'job-pages/',
];

const SRC = path.resolve(__dirname, '..');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map((file) => `/${file}`)
  .filter((file) => file.endsWith('.css') && !OWN_SCALE.some((part) => file.includes(part)));

describe('type scale', () => {
  it('has style files to check', () => expect(files.length).toBeGreaterThan(20));

  it.each(files)('%s uses only sizes on the scale', (file) => {
    const css = readFileSync(path.join(SRC, file), 'utf8');
    const off = [...css.matchAll(/font(?:-size)?:[^;{}]*?(\d+)px/g)]
      .filter((match) => !SIZES.has(Number(match[1])))
      .map((match) => match[0]);
    expect(off).toEqual([]);
  });
});
