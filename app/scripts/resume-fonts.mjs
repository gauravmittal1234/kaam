/**
 * Makes the letters of the resume templates from whole open-licence fonts: only Latin letters,
 * figures and marks, no hinting, as a TTF for the PDF and a WOFF2 for the screen. The names are our
 * own, because the SIL Open Font License keeps the first names for the unchanged fonts.
 *
 *   node scripts/resume-fonts.mjs <folder of the whole TTF files>
 *   node scripts/resume-fonts.mjs --rupee     only puts the rupee sign in the files we have
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import * as fontkit from 'fontkit';

const FACES = [
  ['LiberationSerif-Regular', 'ResumeTimes', 'Regular'],
  ['LiberationSerif-Italic', 'ResumeTimes', 'Italic'],
  ['LiberationSerif-Bold', 'ResumeTimes', 'Bold'],
  ['LinLibertine_R_G', 'ResumeBook', 'Regular'],
  ['LinLibertine_RI_G', 'ResumeBook', 'Italic'],
  ['LinLibertine_RB_G', 'ResumeBook', 'Bold'],
  ['Carlito-Regular', 'ResumeOffice', 'Regular'],
  ['Carlito-Italic', 'ResumeOffice', 'Italic'],
  ['Carlito-Bold', 'ResumeOffice', 'Bold'],
  ['Rubik-Regular', 'ResumeRound', 'Regular'],
  ['Rubik-Bold', 'ResumeRound', 'Bold'],
];
const COPYRIGHT = {
  ResumeTimes:
    'Made from Liberation Serif. Digitized data copyright (c) 2010 Google Corporation. Copyright (c) 2012 Red Hat, Inc.',
  ResumeBook: 'Made from Linux Libertine by Philipp H. Poll, 2003 to 2012.',
  ResumeOffice: 'Made from Carlito. Copyright (c) 2010-2013 by tyPoland Lukasz Dziedzic.',
  ResumeRound: 'Made from Rubik. Copyright (c) 2015 by Hubert & Fischer.',
};
const LICENCE = 'Licensed under the SIL Open Font License, Version 1.1.';

const wanted = [];
const span = (from, to) => {
  for (let code = from; code <= to; code += 1) wanted.push(code);
};
span(0x20, 0x7e);
span(0xa0, 0x17f);
span(0x2010, 0x2015);
span(0x2018, 0x201e);
wanted.push(
  0x218,
  0x219,
  0x21a,
  0x21b,
  0x2020,
  0x2022,
  0x2026,
  0x2030,
  0x20ac,
  0x20b9,
  0x2122,
  0x2212,
);

function readTables(file) {
  const tables = new Map();
  for (let at = 12, left = file.readUInt16BE(4); left > 0; left -= 1, at += 16) {
    const from = file.readUInt32BE(at + 8);
    tables.set(
      file.toString('latin1', at, at + 4),
      file.subarray(from, from + file.readUInt32BE(at + 12)),
    );
  }
  return tables;
}

/** An outline without its hinting, and the glyphs it is put together from. */
function outline(glyph) {
  if (glyph.length === 0) return { bytes: glyph, parts: [] };
  const contours = glyph.readInt16BE(0);
  if (contours >= 0) {
    const at = 10 + contours * 2;
    const length = glyph.readUInt16BE(at);
    return {
      bytes: Buffer.concat([
        glyph.subarray(0, at),
        Buffer.alloc(2),
        glyph.subarray(at + 2 + length),
      ]),
      parts: [],
    };
  }
  const copy = Buffer.from(glyph);
  const parts = [];
  let at = 10;
  let flags;
  do {
    flags = copy.readUInt16BE(at);
    copy.writeUInt16BE(flags & ~0x100, at);
    parts.push(copy.readUInt16BE(at + 2));
    at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
  } while (flags & 0x20);
  return { bytes: copy.subarray(0, at), parts };
}

function cmapOf(pairs) {
  const runs = [];
  for (const [code, gid] of pairs) {
    const last = runs.at(-1);
    if (last && code === last.end + 1 && gid - code === last.delta) last.end = code;
    else runs.push({ start: code, end: code, delta: gid - code });
  }
  runs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const n = runs.length;
  const sub = Buffer.alloc(16 + n * 8);
  const power = 2 ** Math.floor(Math.log2(n));
  [4, sub.length, 0, n * 2, power * 2, Math.log2(power), (n - power) * 2].forEach((value, i) =>
    sub.writeUInt16BE(value, i * 2),
  );
  runs.forEach((run, i) => {
    sub.writeUInt16BE(run.end, 14 + i * 2);
    sub.writeUInt16BE(run.start, 16 + n * 2 + i * 2);
    sub.writeUInt16BE(run.delta & 0xffff, 16 + n * 4 + i * 2);
  });
  const head = Buffer.alloc(12);
  head.writeUInt16BE(1, 2);
  head.writeUInt16BE(3, 4);
  head.writeUInt16BE(1, 6);
  head.writeUInt32BE(12, 8);
  return Buffer.concat([head, sub]);
}

function nameOf(family, style) {
  const entries = [
    [0, COPYRIGHT[family]],
    [1, family],
    [2, style],
    [3, `${family}-${style}`],
    [4, `${family} ${style}`],
    [5, 'Version 1.000'],
    [6, `${family}-${style}`],
    [13, LICENCE],
    [14, 'https://openfontlicense.org'],
  ].map(([id, text]) => [id, Buffer.from(text, 'utf16le').swap16()]);
  const head = Buffer.alloc(6 + entries.length * 12);
  head.writeUInt16BE(entries.length, 2);
  head.writeUInt16BE(head.length, 4);
  let offset = 0;
  entries.forEach(([id, bytes], i) => {
    [3, 1, 0x409, id, bytes.length, offset].forEach((value, k) =>
      head.writeUInt16BE(value, 6 + i * 12 + k * 2),
    );
    offset += bytes.length;
  });
  return Buffer.concat([head, ...entries.map(([, bytes]) => bytes)]);
}

const padded = (bytes) => Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
function sumOf(bytes) {
  let sum = 0;
  const all = padded(bytes);
  for (let at = 0; at < all.length; at += 4) sum = (sum + all.readUInt32BE(at)) >>> 0;
  return sum;
}

function toTtf(tables) {
  const tags = [...tables.keys()].sort();
  const head = Buffer.alloc(12 + tags.length * 16);
  head.writeUInt32BE(0x00010000, 0);
  const power = 2 ** Math.floor(Math.log2(tags.length));
  [tags.length, power * 16, Math.log2(power), (tags.length - power) * 16].forEach((value, i) =>
    head.writeUInt16BE(value, 4 + i * 2),
  );
  let offset = head.length;
  tags.forEach((tag, i) => {
    const bytes = tables.get(tag);
    head.write(tag, 12 + i * 16, 'latin1');
    head.writeUInt32BE(sumOf(bytes), 16 + i * 16);
    head.writeUInt32BE(offset, 20 + i * 16);
    head.writeUInt32BE(bytes.length, 24 + i * 16);
    offset += padded(bytes).length;
  });
  const file = Buffer.concat([head, ...tags.map((tag) => padded(tables.get(tag)))]);
  const headAt = 12 + tags.indexOf('head') * 16;
  file.writeUInt32BE((0xb1b0afba - sumOf(file)) >>> 0, file.readUInt32BE(headAt + 8) + 8);
  return file;
}

function toWoff2(ttf) {
  const tables = readTables(ttf);
  // WOFF2 wants loca straight after glyf.
  const tags = [...tables.keys()]
    .filter((tag) => tag !== 'loca')
    .flatMap((tag) => (tag === 'glyf' ? ['glyf', 'loca'] : [tag]));
  const base128 = (value) => {
    const out = [value & 127];
    for (let rest = value >>> 7; rest > 0; rest >>>= 7) out.unshift((rest & 127) | 128);
    return Buffer.from(out);
  };
  const directory = Buffer.concat(
    tags.flatMap((tag) => [
      // An own tag; for glyf and loca, version 3: stored as they are.
      Buffer.from([63 | (tag === 'glyf' || tag === 'loca' ? 0xc0 : 0)]),
      Buffer.from(tag, 'latin1'),
      base128(tables.get(tag).length),
    ]),
  );
  const data = brotliCompressSync(Buffer.concat(tags.map((tag) => tables.get(tag))), {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT,
      [constants.BROTLI_PARAM_QUALITY]: 11,
    },
  });
  const body = padded(Buffer.concat([directory, data]));
  const head = Buffer.alloc(48);
  head.write('wOF2', 0, 'latin1');
  head.writeUInt32BE(0x00010000, 4);
  head.writeUInt32BE(48 + body.length, 8);
  head.writeUInt16BE(tags.length, 12);
  head.writeUInt32BE(ttf.length, 16);
  head.writeUInt32BE(data.length, 20);
  head.writeUInt16BE(1, 24);
  return Buffer.concat([head, body]);
}

/**
 * A font without a rupee sign borrows one from another font, and the PDF maker breaks the line there:
 * "₹-60,000". So a missing sign is drawn into a free place of the font, as tall as its figures.
 */
const RUPEE = 0x20b9;
const RUPEE_FROM = {
  ResumeTimes: 'SourceSerif4',
  ResumeBook: 'SourceSerif4',
  ResumeRound: 'Inter',
};
function withRupee(ttf, donorFile) {
  const font = fontkit.create(ttf);
  if (font.hasGlyphForCodePoint(RUPEE)) return ttf;
  const donor = fontkit.create(donorFile);
  const tall = (one) => one.glyphForCodePoint(0x31).bbox.maxY;
  const scale = tall(font) / tall(donor);
  const sign = donor.glyphForCodePoint(RUPEE);
  const contours = [];
  const at = ([x, y], on) => ({ x: Math.round(x * scale), y: Math.round(y * scale), on });
  for (const { command, args } of sign.path.commands) {
    if (command === 'moveTo') contours.push([at(args, 1)]);
    else if (command === 'lineTo') contours.at(-1).push(at(args, 1));
    else if (command === 'quadraticCurveTo')
      contours.at(-1).push(at(args.slice(0, 2), 0), at(args.slice(2), 1));
    else if (command !== 'closePath') throw new Error(`An outline we cannot copy: ${command}`);
  }
  for (const contour of contours) {
    const [first, last] = [contour[0], contour.at(-1)];
    if (contour.length > 1 && first.x === last.x && first.y === last.y) contour.pop();
  }
  const points = contours.flat();
  const words = (list) => {
    const bytes = Buffer.alloc(list.length * 2);
    list.forEach((value, i) => bytes.writeInt16BE(value, i * 2));
    return bytes;
  };
  const steps = (axis) => words(points.map((one, i) => one[axis] - (points[i - 1]?.[axis] ?? 0)));
  const xs = points.map((one) => one.x);
  const ys = points.map((one) => one.y);
  let end = -1;
  const drawn = Buffer.concat([
    words([contours.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]),
    words(contours.map((contour) => (end += contour.length))),
    words([0]),
    Buffer.from(points.map((one) => one.on)),
    steps('x'),
    steps('y'),
  ]);

  const tables = readTables(ttf);
  const [glyf, loca] = [tables.get('glyf'), Buffer.from(tables.get('loca'))];
  const measured = tables.get('hhea').readUInt16BE(34);
  const mapped = new Set(font.characterSet.map((code) => font.glyphForCodePoint(code).id));
  let gid = 1;
  while (mapped.has(gid) || loca.readUInt32BE(gid * 4) !== loca.readUInt32BE(gid * 4 + 4)) gid += 1;
  if (gid >= measured) throw new Error('No free place with a width of its own.');
  const start = loca.readUInt32BE(gid * 4);
  const bytes = padded(drawn);
  for (let i = gid + 1; i <= font.numGlyphs; i += 1)
    loca.writeUInt32BE(loca.readUInt32BE(i * 4) + bytes.length, i * 4);
  const hmtx = Buffer.from(tables.get('hmtx'));
  hmtx.writeUInt16BE(Math.round(sign.advanceWidth * scale), gid * 4);
  hmtx.writeInt16BE(Math.min(...xs), gid * 4 + 2);
  const maxp = Buffer.from(tables.get('maxp'));
  maxp.writeUInt16BE(Math.max(maxp.readUInt16BE(6), points.length), 6);
  maxp.writeUInt16BE(Math.max(maxp.readUInt16BE(8), contours.length), 8);
  const head = Buffer.from(tables.get('head'));
  head.writeUInt32BE(0, 8);
  const pairs = [...font.characterSet, RUPEE]
    .filter((code) => code < 0xffff)
    .sort((a, b) => a - b)
    .map((code) => [code, code === RUPEE ? gid : font.glyphForCodePoint(code).id]);
  tables
    .set('glyf', Buffer.concat([glyf.subarray(0, start), bytes, glyf.subarray(start)]))
    .set('loca', loca)
    .set('hmtx', hmtx)
    .set('maxp', maxp)
    .set('head', head)
    .set('cmap', cmapOf(pairs));
  return toTtf(tables);
}
const donorOf = (family, style) =>
  readFileSync(path.join(to, `${RUPEE_FROM[family]}-${style === 'Bold' ? 'Bold' : 'Regular'}.ttf`));
function save(family, style, made) {
  const ttf = RUPEE_FROM[family] ? withRupee(made, donorOf(family, style)) : made;
  const woff2 = toWoff2(ttf);
  writeFileSync(path.join(to, `${family}-${style}.ttf`), ttf);
  writeFileSync(path.join(to, `${family}-${style}.woff2`), woff2);
  process.stdout.write(`${[family, style, ttf.length, woff2.length].join(' ')}\n`);
}

const from = process.argv[2];
const to = path.resolve('src/modules/resumes/fonts');
if (from === '--rupee') {
  for (const [, family, style] of FACES)
    if (RUPEE_FROM[family])
      save(family, style, readFileSync(path.join(to, `${family}-${style}.ttf`)));
  process.exit();
}
for (const [name, family, style] of FACES) {
  const file = readFileSync(path.join(from, `${name}.ttf`));
  const font = fontkit.create(file);
  const old = readTables(file);
  const isLong = old.get('head').readInt16BE(50) === 1;
  const place = (gid) =>
    isLong ? old.get('loca').readUInt32BE(gid * 4) : old.get('loca').readUInt16BE(gid * 2) * 2;
  const pairs = [...new Set(wanted)]
    .sort((a, b) => a - b)
    .filter((code) => font.hasGlyphForCodePoint(code))
    .map((code) => [code, font.glyphForCodePoint(code).id]);
  const keep = new Map();
  const add = (gid) => {
    if (keep.has(gid)) return;
    const one = outline(old.get('glyf').subarray(place(gid), place(gid + 1)));
    keep.set(gid, one.bytes);
    one.parts.forEach(add);
  };
  [0, ...pairs.map(([, gid]) => gid)].forEach(add);
  const glyphs = [];
  const loca = Buffer.alloc((font.numGlyphs + 1) * 4);
  let offset = 0;
  for (let gid = 0; gid < font.numGlyphs; gid += 1) {
    loca.writeUInt32BE(offset, gid * 4);
    const bytes = padded(keep.get(gid) ?? Buffer.alloc(0));
    glyphs.push(bytes);
    offset += bytes.length;
  }
  loca.writeUInt32BE(offset, font.numGlyphs * 4);
  const head = Buffer.from(old.get('head'));
  head.writeUInt32BE(0, 8);
  head.writeInt16BE(1, 50);
  const post = Buffer.from(old.get('post').subarray(0, 32));
  post.writeUInt32BE(0x00030000, 0);
  const tables = new Map([
    ['head', head],
    ['glyf', Buffer.concat(glyphs)],
    ['loca', loca],
    ['cmap', cmapOf(pairs)],
    ['name', nameOf(family, style)],
    ['post', post],
    ...['hhea', 'hmtx', 'maxp', 'OS/2', 'GPOS', 'GDEF']
      .filter((tag) => old.has(tag))
      .map((tag) => [tag, old.get(tag)]),
  ]);
  save(family, style, toTtf(tables));
}
