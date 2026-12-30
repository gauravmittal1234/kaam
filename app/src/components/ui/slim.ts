/** Where the bar of a page is: in its own place, out of sight, or back under the top bar. */
export type Slim = 'rest' | 'away' | 'shown';

/** Less than this is not a decision to go up or down. */
const SURE = 6;

export function nextSlim({
  now,
  isInPlace,
  by,
  isInUse,
}: {
  now: Slim;
  isInPlace: boolean;
  /** How far the page went since the last look. Down is positive. */
  by: number;
  /** Something of it is open. */
  isInUse: boolean;
}): Slim {
  if (isInPlace) return 'rest';
  if (isInUse || by <= -SURE) return 'shown';
  if (by >= SURE) return 'away';
  // Out of its place, and hardly moved: it keeps out of the way.
  return now === 'rest' ? 'away' : now;
}
