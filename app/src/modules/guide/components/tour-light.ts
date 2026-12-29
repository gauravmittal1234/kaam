import { cardAt, footUnder, freeArea, isDocked, lightOf, scrollBy, type View } from '../tour/place';

/** The thing that is lit on the page, found and measured. For the browser only. */
export interface Lit {
  element: HTMLElement;
  /** The first choice, not a stand-in such as a tab of the bar. */
  isBest: boolean;
  anchors: readonly string[];
}

const isSeen = (element: Element) =>
  element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';

/** The first that can be seen. The last of several is the stand-in, and never counts as best. */
export function findAnchor(anchors: readonly string[]): Lit | null {
  for (const [index, anchor] of anchors.entries()) {
    const element = [...document.querySelectorAll<HTMLElement>(anchor)].find(isSeen);
    if (element) {
      return { element, isBest: anchors.length === 1 || index < anchors.length - 1, anchors };
    }
  }
  return null;
}

/** The page is there, and its parts are still on their way: the word every skeleton comes with. */
export const isLoading = () =>
  [...document.querySelectorAll('#main [role="status"]')].some(
    (element) => element.textContent?.trim() === 'Loading…',
  );

/** Held in place by the window, such as a tab of the bar: the page cannot bring it nearer. */
function isPinned(element: HTMLElement): boolean {
  for (let at: HTMLElement | null = element; at && at !== document.body; at = at.parentElement) {
    if (['fixed', 'sticky'].includes(getComputedStyle(at).position)) return true;
  }
  return false;
}

function viewOf(): View {
  const [bar, tabs] = [
    document.querySelector('header:has(nav[aria-label="Main"])'),
    document.querySelector('nav[aria-label="Main"]'),
  ];
  const foot = tabs && getComputedStyle(tabs).position === 'fixed' ? tabs.clientHeight : 0;
  return {
    width: document.documentElement.clientWidth,
    height: window.innerHeight,
    top: Math.max(0, bar?.getBoundingClientRect().bottom ?? 0),
    foot,
  };
}

/** Scroll the page so that the thing stands free of the bars and the card. Returns how far. */
export function bringIntoView(lit: Lit, card: HTMLElement): number {
  if (isPinned(lit.element)) return 0;
  const view = viewOf();
  const free = freeArea(view, isDocked(view) ? card.offsetHeight : null);
  const most = document.documentElement.scrollHeight - view.height - window.scrollY;
  const by = Math.max(
    -window.scrollY,
    Math.min(scrollBy(lit.element.getBoundingClientRect(), free), most),
  );
  if (by === 0) return 0;
  const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollBy({ top: by, behavior: isStill ? 'instant' : 'smooth' });
  return by;
}

/**
 * Put the light on the thing and the card beside it. `scrolled`: how far the page is about to
 * move, so that both go straight to where the thing will be. The numbers are set as properties
 * from here, which the page's security policy allows; `tour.module.css` does the rest.
 */
export function place(
  layer: HTMLElement,
  card: HTMLElement,
  lit: Lit | null,
  scrolled: number,
): void {
  const view = viewOf();
  const isAtFoot = isDocked(view);
  let light = null;
  let isHeld = false;
  if (lit) {
    // Drawn anew by the page meanwhile.
    if (!lit.element.isConnected) lit.element = findAnchor(lit.anchors)?.element ?? lit.element;
    const { x, y, width, height } = lit.element.getBoundingClientRect();
    isHeld = isPinned(lit.element);
    const free = isHeld ? null : freeArea(view, isAtFoot ? card.offsetHeight : null);
    if (lit.element.isConnected && width > 0) {
      light = lightOf({ x, y: y - scrolled, width, height }, view, free);
    }
  }
  const at = cardAt(light, { width: card.offsetWidth, height: card.offsetHeight }, view);
  const spot = light ?? { x: view.width / 2, y: view.height / 2, width: 0, height: 0 };
  const values = {
    '--light-x': spot.x,
    '--light-y': spot.y,
    '--light-w': spot.width,
    '--light-h': spot.height,
    '--card-x': at.x,
    '--card-y': at.y,
    '--tour-foot': footUnder(view, light, isHeld),
  };
  layer.toggleAttribute('data-docked', isAtFoot);
  layer.toggleAttribute('data-lit', light !== null);
  for (const [name, value] of Object.entries(values)) {
    const text = `${Math.round(value)}px`;
    if (layer.style.getPropertyValue(name) !== text) layer.style.setProperty(name, text);
  }
}
