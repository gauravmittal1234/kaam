import { randomFrom } from './read';

/**
 * Shapes as if cut from paper with scissors, each from a seed: the same person always gets the
 * same ones. Every path fits a box of 200 by 200 around its middle.
 */

const n = (value: number) => Number(value.toFixed(1));
type Point = readonly [number, number];

/** A smooth line through all points and back to the first. */
function closed(points: Point[]): string {
  const at = (index: number) => points[(index + points.length) % points.length] as Point;
  const start = at(0);
  let path = `M${n(start[0])} ${n(start[1])}`;
  points.forEach((_, index) => {
    const [before, here, next, after] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
    path += `C${n(here[0] + (next[0] - before[0]) / 6)} ${n(here[1] + (next[1] - before[1]) / 6)} ${n(next[0] - (after[0] - here[0]) / 6)} ${n(next[1] - (after[1] - here[1]) / 6)} ${n(next[0])} ${n(next[1])}`;
  });
  return `${path}Z`;
}
const around = (count: number, radius: (index: number) => number): Point[] =>
  Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    return [Math.cos(angle) * radius(index), Math.sin(angle) * radius(index)] as const;
  });

/** Seaweed: a stem that bends, with rounded lobes on both sides. */
function frond(random: () => number): string {
  const lobes = 4 + Math.floor(random() * 3);
  const bend = (random() - 0.5) * 46;
  const step = 168 / lobes;
  const middle = (y: number) => bend * Math.sin(((y + 90) / 180) * Math.PI);
  const reach = (index: number) =>
    (54 + random() * 30) * (0.62 + 0.55 * Math.sin(((index + 0.9) / (lobes + 0.4)) * Math.PI));
  const side = (way: 1 | -1) =>
    Array.from({ length: lobes }, (_, index) => ({ index, length: reach(index) * way }));
  const stem = 7;
  let path = `M${n(middle(94) - stem * 0.7)} 96L${n(middle(94) + stem * 0.7)} 96`;
  for (const { index, length } of side(1)) {
    const y = 84 - index * step;
    const x = middle(y) + stem;
    const lift = 16 + index * 3;
    path += `L${n(x)} ${n(y)}C${n(x + length * 0.5)} ${n(y + 5)} ${n(x + length * 1.02)} ${n(y - lift * 0.3)} ${n(x + length)} ${n(y - lift - step * 0.22)}C${n(x + length * 0.94)} ${n(y - lift - step * 0.72)} ${n(x + length * 0.36)} ${n(y - step * 0.62)} ${n(middle(y - step * 0.8) + stem)} ${n(y - step * 0.8)}`;
  }
  const top = middle(-84);
  path += `C${n(top + 13)} -92 ${n(top + 9)} -101 ${n(top)} -101C${n(top - 9)} -101 ${n(top - 13)} -92 ${n(top - stem)} -84`;
  for (const { index, length } of side(-1).reverse()) {
    const y = 84 - index * step;
    const x = middle(y) - stem;
    const lift = 16 + index * 3;
    path += `L${n(middle(y - step * 0.8) - stem)} ${n(y - step * 0.8)}C${n(x + length * 0.36)} ${n(y - step * 0.62)} ${n(x + length * 0.94)} ${n(y - lift - step * 0.72)} ${n(x + length)} ${n(y - lift - step * 0.22)}C${n(x + length * 1.02)} ${n(y - lift * 0.3)} ${n(x + length * 0.5)} ${n(y + 5)} ${n(x)} ${n(y)}`;
  }
  return `${path}Z`;
}
/** A flower or a star with soft points. */
function bloom(random: () => number): string {
  const petals = 5 + Math.floor(random() * 4);
  const deep = 34 + random() * 14;
  const reach = Array.from({ length: petals }, () => 78 + random() * 20);
  return closed(
    around(petals * 4, (index) => {
      const own = reach[Math.floor(index / 4)] as number;
      return index % 4 === 0 ? deep : index % 4 === 2 ? own : own * 0.82;
    }),
  );
}
/** A pebble. */
const pebble = (random: () => number) => closed(around(7, () => 58 + random() * 38));
/** A sun with a wavy edge. */
function sun(random: () => number): string {
  const waves = 11 + Math.floor(random() * 5);
  return closed(around(waves * 2, (index) => (index % 2 ? 68 : 88) + random() * 7));
}
/** A long leaf, cut in two strokes. */
function leaf(random: () => number): string {
  const wide = 38 + random() * 22;
  const lean = (random() - 0.5) * 40;
  return `M${n(lean)} 98C${n(wide * 1.5)} 46 ${n(wide * 1.2)} -48 ${n(-lean)} -98C${n(-wide * 1.1)} -52 ${n(-wide * 1.5)} 40 ${n(lean)} 98Z`;
}

const SHAPES = [frond, bloom, frond, leaf, sun, frond, pebble];
/** `like` picks the kind; the seed how it is cut. */
export const cutout = (seed: number, like: number): string =>
  (SHAPES[like % SHAPES.length] ?? frond)(randomFrom(seed));

export interface Piece {
  /** The sheet under the shape, not quite straight. */
  sheet: string;
  path: string;
  x: number;
  y: number;
  size: number;
  turn: number;
  ground: number;
  colour: number;
}
/** A wall of cut-outs: sheets of colour side by side, with a shape on each. */
export function wall(seed: number, columns: number[], width: number, height: number): Piece[] {
  const random = randomFrom(seed);
  const pieces: Piece[] = [];
  const kind = Math.floor(random() * SHAPES.length);
  let left = 0;
  let last = -1;
  columns.forEach((share, column) => {
    const wide = width * share;
    const rows = wide > width * 0.4 ? 2 : 3;
    const cuts = [0];
    for (let row = 1; row < rows; row += 1)
      cuts.push((height * (row + (random() - 0.5) * 0.42)) / rows);
    cuts.push(height);
    for (let row = 0; row < rows; row += 1) {
      const [top, bottom] = [cuts[row] as number, cuts[row + 1] as number];
      const off = () => (random() - 0.5) * 14;
      let ground = Math.floor(random() * 6);
      while (ground === last) ground = (ground + 1) % 6;
      last = ground;
      const tall = bottom - top;
      pieces.push({
        sheet: `M${n(left - 6 + off())} ${n(top - 6 + off())}L${n(left + wide + 6 + off())} ${n(top - 6 + off())}L${n(left + wide + 6 + off())} ${n(bottom + 6 + off())}L${n(left - 6 + off())} ${n(bottom + 6 + off())}Z`,
        path: cutout(Math.floor(random() * 1e9), kind + column * 3 + row * 2),
        x: n(left + wide / 2),
        y: n(top + tall / 2),
        size: n((Math.min(wide, tall) / 200) * (0.86 + random() * 0.14)),
        turn: n((random() - 0.5) * 46),
        ground,
        colour: (ground + 1 + Math.floor(random() * 5)) % 6,
      });
    }
    left += wide;
  });
  return pieces;
}
