import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';
import { getConfig } from '@/lib/config';
import { escape } from './html';

/**
 * The picture shown when a page is shared: its heading, one sentence, and a small chart of its
 * own numbers. Letters are drawn as shapes from the website's own font, so the picture is the
 * same whatever fonts the server has.
 */
export interface Picture {
  heading: string;
  sentence: string;
  /** Up to five rows, the largest first. */
  rows: { name: string; count: number }[];
}

interface Run {
  glyphs: { path: { toSVG(): string } }[];
  positions: { xAdvance: number; xOffset: number; yOffset: number }[];
}
interface Font {
  unitsPerEm: number;
  layout(text: string): Run;
  hasGlyphForCodePoint(code: number): boolean;
  getVariation(axes: Record<string, number>): Font;
}

// The bundler would take the browser's copy of it.
const load = createRequire(path.join(process.cwd(), 'package.json'));
const fonts = new Map<string, Font>();
function font(weight: number, isExtended = false): Font {
  const key = `${weight}/${isExtended}`;
  const known = fonts.get(key);
  if (known) return known;
  const file = path.join(getConfig().siteDir, `img/fonts/figtree${isExtended ? '-ext' : ''}.woff2`);
  const fontkit = load('fontkit') as { create(bytes: Buffer): Font };
  const made = fontkit.create(readFileSync(file)).getVariation({ wght: weight });
  fonts.set(key, made);
  return made;
}

interface Line {
  svg: string;
  width: number;
}
function draw(text: string, size: number, weight: number, fill: string): Line {
  let x = 0;
  let svg = '';
  // The rupee sign and accents stand in a second file; what neither has is left out.
  const main = font(weight);
  const pieces: { font: Font; text: string }[] = [];
  for (const letter of text) {
    const code = letter.codePointAt(0)!;
    const from = main.hasGlyphForCodePoint(code)
      ? main
      : [font(weight, true)].find((each) => each.hasGlyphForCodePoint(code));
    if (!from) continue;
    const last = pieces.at(-1);
    if (last?.font === from) last.text += letter;
    else pieces.push({ font: from, text: letter });
  }
  for (const piece of pieces) {
    const scale = size / piece.font.unitsPerEm;
    const run = piece.font.layout(piece.text);
    run.glyphs.forEach((glyph, index) => {
      const at = run.positions[index]!;
      const shape = glyph.path.toSVG();
      if (shape)
        svg += `<path transform="translate(${(x + at.xOffset * scale).toFixed(1)} 0) scale(${scale} ${-scale})" d="${shape}"/>`;
      x += at.xAdvance * scale;
    });
  }
  return { svg: `<g fill="${fill}">${svg}</g>`, width: x };
}

function wrap(text: string, size: number, weight: number, width: number, most: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (line && draw(longer, size, weight, '#000').width > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  lines.push(line);
  if (lines.length <= most) return lines;
  return [...lines.slice(0, most - 1), `${lines[most - 1]!.replace(/[,.]?$/, '')}…`];
}

const WHITE = '#FFFFFF';
const PALE = '#D5D7F7';
const INDIGO = '#3B3FD8';
const DEEP = '#2B2EB4';
const MARIGOLD = '#FFB020';

export function pictureSvg({ heading, sentence, rows }: Picture): string {
  const size = heading.length > 44 ? 58 : 70;
  const put = (line: Line, x: number, y: number) =>
    `<g transform="translate(${x} ${y})">${line.svg}</g>`;
  let y = 128 + size * 0.78;
  let words = '';
  for (const line of wrap(heading, size, 700, 1040, 3)) {
    words += put(draw(line, size, 700, WHITE), 72, y);
    y += size * 1.1;
  }
  y += 4;
  for (const line of wrap(sentence, 30, 400, 1040, 2)) {
    words += put(draw(line, 30, 400, PALE), 72, y);
    y += 42;
  }
  // As many rows as fit between the words and the edge.
  const shown = rows.slice(0, Math.min(5, Math.floor((604 - y) / 46)));
  const top = Math.max(1, ...shown.map((row) => row.count));
  let row = 604 - shown.length * 46;
  for (const [index, { name, count }] of shown.entries()) {
    const long = wrap(name, 25, 400, 390, 1)[0]!;
    const bar = Math.max(6, (count / top) * 560);
    words += put(draw(long, 25, 400, WHITE), 72, row + 24);
    words += `<rect x="480" y="${row + 4}" width="${bar.toFixed(1)}" height="24" rx="5" fill="${index === 0 ? MARIGOLD : WHITE}"/>`;
    words += put(draw(count.toLocaleString('en-IN'), 25, 600, WHITE), 480 + bar + 14, row + 25);
    row += 46;
  }
  const brand = draw('rolish.in', 28, 600, WHITE);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><title>${escape(heading)}</title><rect width="1200" height="630" fill="${INDIGO}"/><path fill="${DEEP}" d="M0 0H520A315 315 0 0 1 520 630H0Z"/>${put(brand, 72, 92)}${words}</svg>`;
}

const DRAWN_KEPT = 120;
const drawn = new Map<string, Promise<Buffer>>();
/** Drawn once for the same words and numbers. */
export function sharePicture(picture: Picture): Promise<Buffer> {
  const key = JSON.stringify(picture);
  const known = drawn.get(key);
  if (known) return known;
  if (drawn.size >= DRAWN_KEPT) drawn.delete(drawn.keys().next().value!);
  const made = sharp(Buffer.from(pictureSvg(picture)))
    .png({ palette: true })
    .toBuffer();
  drawn.set(key, made);
  made.catch(() => drawn.delete(key));
  return made;
}
