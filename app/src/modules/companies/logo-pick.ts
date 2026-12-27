import type { SiteIcon } from '@/ports/web-research';

/** Which of a site's icons to try, best first. Nothing here touches the network. */

export interface IconToTry {
  url: string;
  /** Smaller than this, on either side, is no use. */
  minSide: number;
}

export const MIN_ICON_SIDE = 48;
/** The old favicon is the last thing tried, so a little less is asked of it. */
export const MIN_FAVICON_SIDE = 32;
export const MAX_ICONS_TRIED = 6;

/** The largest square size an icon says it has. 0: it does not say. Null: only unusable ones. */
function statedSide(sizes: string | null): number | null {
  const pairs = [...(sizes ?? '').matchAll(/(\d{1,5})x(\d{1,5})/g)];
  if (pairs.length === 0) return 0;
  const square = pairs.filter((pair) => pair[1] === pair[2]).map((pair) => Number(pair[1]));
  const side = Math.max(0, ...square);
  return side >= MIN_ICON_SIDE ? side : null;
}

const isSvg = (icon: SiteIcon) =>
  Boolean(icon.type?.includes('svg')) || /\.svgz?$/i.test(new URL(icon.url).pathname);

const isPngOrWebp = (icon: SiteIcon) =>
  icon.type
    ? /^image\/(png|webp)\b/.test(icon.type)
    : /\.(png|webp)$/i.test(new URL(icon.url).pathname);

/**
 * The page's Apple touch icons, then its PNG and WebP icons, each kind largest first; then the
 * two places an icon has when no page names it. `home` is the page's final address.
 */
export function iconsToTry(icons: SiteIcon[], home: string): IconToTry[] {
  const usable = icons
    .filter((icon) => !isSvg(icon))
    .flatMap((icon) => {
      const side = statedSide(icon.sizes);
      return side === null ? [] : [{ ...icon, side }];
    })
    .sort((a, b) => b.side - a.side);
  const named = [
    ...usable.filter((icon) => icon.isApple),
    ...usable.filter((icon) => !icon.isApple && isPngOrWebp(icon)),
  ].map((icon) => icon.url);
  const usual = new URL('/apple-touch-icon.png', home).href;
  const favicon = new URL('/favicon.ico', home).href;
  return [
    ...[...new Set([...named.slice(0, MAX_ICONS_TRIED - 2), usual])].map((url) => ({
      url,
      minSide: MIN_ICON_SIDE,
    })),
    { url: favicon, minSide: MIN_FAVICON_SIDE },
  ];
}
