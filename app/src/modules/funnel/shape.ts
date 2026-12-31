import { STEPS, type Counts, type Target } from './targets';

/**
 * The drawing's geometry, true to the numbers: half as many is half as high. Only what would be a
 * hairline gets a least height, so that one offer can be seen; its number stands beside it.
 */
const LEAST = 0.05;
const share = (count: number, whole: number): number =>
  count <= 0 ? 0 : Math.min(1, Math.max(LEAST, count / whole));

/** How open the outline is at each step, 0 to 1. */
export function outlineOf(target: Target): number[] {
  const interview = share(target.interview, target.applied);
  // Nothing is published for replies: between the two in shape, and said in words.
  return [1, Math.sqrt(interview), interview, share(1, target.applied)];
}

/** Where a pace would take them, on the same scale. Replies follow the shape: see above. */
export function aheadOf(ahead: Omit<Counts, 'replied'>, counts: Counts, target: Target): number[] {
  const applied = share(ahead.applied, target.applied);
  const interview = share(ahead.interview, target.applied);
  const replied = Math.max(Math.sqrt(applied * interview), share(counts.replied, target.applied));
  // Part of an offer is not an offer: it shows once a whole one is usual.
  const offer = ahead.offer >= 1 ? share(ahead.offer, target.applied) : 0;
  return [applied, replied, interview, offer];
}

/** The same for their own counts, on the outline's scale. */
export const fillOf = (counts: Counts, { applied }: { applied: number }): number[] =>
  STEPS.map((step) => share(counts[step], applied));

const round = (value: number) => Math.round(value * 10) / 10;

export interface Box {
  width: number;
  height: number;
}

/** How much a step opens while it is chosen, and the room kept for that. */
const SWELL = 1.09;
const LEVEL = 0.22;
const CORNER = 8;

/** The chosen step, a little wider: the shape answers the hand. */
export const swollen = (open: number[], chosen: number): number[] =>
  open.map((value, index) => (index === chosen ? value * SWELL : value));

/** How far the edge is from the middle line, as a part of the whole height. */
export const edgeOf = (open: number): number => open / SWELL / 2;

/**
 * One closed shape around the middle line: nearly level where each step begins, then
 * narrowing to the next. A step with nothing in it is a point, so the shape ends there.
 */
export function funnelPath(open: number[], { width, height }: Box): string {
  const last = open.length - 1;
  const column = width / open.length;
  const middle = height / 2;
  const half = open.map((value) => (value * height) / SWELL / 2);
  const levelEnd = (index: number) => (index + (index === last ? 1 : LEVEL)) * column;
  const side = (sign: 1 | -1, index: number) => round(middle + sign * (half[index] as number));

  const start = Math.min(CORNER, half[0] as number);
  const end = Math.min(CORNER / 2, half[last] as number);
  let path = `M0 ${round(middle)}V${round(side(-1, 0) + start)}Q0 ${side(-1, 0)} ${round(start)} ${side(-1, 0)}`;
  for (let index = 0; index < last; index += 1) {
    const [from, to] = [levelEnd(index), (index + 1) * column];
    const bend = round((from + to) / 2);
    path += `H${round(from)}C${bend} ${side(-1, index)} ${bend} ${side(-1, index + 1)} ${round(to)} ${side(-1, index + 1)}`;
  }
  path += `H${round(width - end)}Q${width} ${side(-1, last)} ${width} ${round(side(-1, last) + end)}`;
  path += `V${round(side(1, last) - end)}Q${width} ${side(1, last)} ${round(width - end)} ${side(1, last)}`;
  for (let index = last - 1; index >= 0; index -= 1) {
    const [from, to] = [(index + 1) * column, levelEnd(index)];
    const bend = round((from + to) / 2);
    path += `H${round(from)}C${bend} ${side(1, index + 1)} ${bend} ${side(1, index)} ${round(to)} ${side(1, index)}`;
  }
  return `${path}H${round(start)}Q0 ${side(1, 0)} 0 ${round(side(1, 0) - start)}Z`;
}
