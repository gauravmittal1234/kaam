/**
 * How far one turn of the wheel over a part that scrolls by itself moves the page instead.
 * 0: the part takes it.
 */
export function wheelMove({
  delta,
  below,
  pageTop,
  pageLeft,
  partTop,
  startedAtTop,
}: {
  /** Down is positive, in pixels. */
  delta: number;
  /** How much of the part is still below the window. */
  below: number;
  /** How far the page is down, and how much further it goes. */
  pageTop: number;
  pageLeft: number;
  /** How far the part itself is down. */
  partTop: number;
  /** This movement of the hand began with the part at its top. */
  startedAtTop: boolean;
}): number {
  if (delta > 0) {
    // Read further down already: its place is not taken from the reader.
    if (partTop > 0) return 0;
    const room = Math.min(below, pageLeft);
    return room >= 1 ? Math.min(delta, Math.ceil(room)) : 0;
  }
  // A long pull up through the part stops at its top; the next one brings the page back.
  if (delta < 0 && partTop <= 0 && startedAtTop && pageTop > 0) return Math.max(delta, -pageTop);
  return 0;
}
