import { cutFigure } from '../web-resume/read';

/** How fast a page goes by, in its own pixels a second, and the least and most time it takes. */
const SPEED = 620;
const [LEAST, MOST] = [3200, 14_000];

/**
 * Scrolls a box from where it is to its end, slowly at both ends, as a hand would. A person who
 * scrolls or presses in it takes over at once. Stopping it early sends the page back to its top.
 */
export function tour(box: HTMLElement, onEnd: () => void): () => void {
  const from = box.scrollTop;
  const way = box.scrollHeight - box.clientHeight - from;
  if (way < 8 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    onEnd();
    return () => {};
  }
  const time = Math.min(MOST, Math.max(LEAST, (way / SPEED) * 1000));
  const hands = new AbortController();
  let isDone = false;
  let frame = 0;
  let start = 0;
  const finish = () => {
    isDone = true;
    hands.abort();
    cancelAnimationFrame(frame);
    onEnd();
  };
  const step = (now: number) => {
    start ||= now + 350;
    const at = Math.min(1, Math.max(0, (now - start) / time));
    box.scrollTop = from + way * (at < 0.5 ? 2 * at * at : 1 - (-2 * at + 2) ** 2 / 2);
    if (at < 1) frame = requestAnimationFrame(step);
    else finish();
  };
  frame = requestAnimationFrame(step);
  for (const type of ['wheel', 'pointerdown', 'keydown'])
    box.addEventListener(type, finish, { signal: hands.signal, passive: true });
  return () => {
    if (isDone) return;
    hands.abort();
    cancelAnimationFrame(frame);
    box.scrollTo({ top: 0, behavior: 'smooth' });
  };
}

/**
 * Brings a line that was just typed into sight: its figure where the design sets that large, or
 * else the line itself. Without a wish for movement it is there at once.
 */
export function showLine(box: HTMLElement, line: string): void {
  const text = line.trim().replace(/\s+/g, ' ');
  const figure = cutFigure(text);
  const isSeen = (one: Element) => one.getClientRects().length > 0;
  const says = (part: string) => (one: Element) =>
    isSeen(one) && (one.textContent ?? '').replace(/\s+/g, ' ').includes(part);
  const place =
    (figure && [...box.querySelectorAll(LARGE)].find(says(figure))) ||
    [...box.querySelectorAll('[data-line]')].find(says(text));
  if (!place) return;
  const seen = box.getBoundingClientRect();
  const at = place.getBoundingClientRect();
  // Fully on the screen already: it stays still.
  if (at.top >= seen.top && at.bottom <= seen.bottom) return;
  // The page is drawn smaller than it is, and scrolls in its own size.
  const scale = seen.height / box.offsetHeight || 1;
  const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.scrollTo({
    top: box.scrollTop + (at.top - seen.top) / scale - box.clientHeight / 3,
    behavior: isStill ? 'instant' : 'smooth',
  });
}
/** What the designs set the best figure in. */
const LARGE = '.da-top b, .da-large, .cr-top b, .pr-figure';
