/** Where the light and the card stand, worked out from sizes alone. */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface View {
  width: number;
  height: number;
  /** Taken by the bar at the top, and by what is pinned to the foot. */
  top: number;
  foot: number;
}
export interface Size {
  width: number;
  height: number;
}

/** Between the lit thing and the edge of its light. */
const ROOM = 8;
/** Between the light and the card, and between the card and the edge of the window. */
const GAP = 16;
/** A thing lower than this is a line or a button: the card goes under or over it. */
const LOW = 96;

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, Math.max(low, high)));

/** On a small window, or one made small by zoom, the card is docked at the foot. */
export const isDocked = ({ width, height }: Size) => width < 760 || height < 560;

/** The part of the window that is free for the lit thing: `card` is what the docked card takes. */
export function freeArea(view: View, card: number | null): { top: number; bottom: number } {
  const bottom = card === null ? view.height : view.height - view.foot - card - GAP;
  return { top: view.top, bottom: Math.max(view.top + LOW, bottom) };
}

/** How far the page has to scroll for the thing to stand in the free part. 0: it does already. */
export function scrollBy(thing: Box, free: { top: number; bottom: number }): number {
  const top = free.top + GAP;
  const bottom = free.bottom - GAP;
  if (thing.y >= top && thing.y + thing.height <= bottom) return 0;
  if (thing.height > bottom - top) return Math.round(thing.y - top);
  return Math.round(thing.y - (top + bottom - thing.height) / 2);
}

/** What the docked card stands on: the bar at the foot, or a lit thing that is pinned above it. */
export function footUnder(view: View, light: Box | null, isPinned: boolean): number {
  const isLow = isPinned && light !== null && light.y > view.height / 2;
  return isLow ? Math.max(view.foot, view.height - light.y) : view.foot;
}

/** The light around a thing: a little larger, and never past the free part or the window. */
export function lightOf(
  thing: Box,
  view: View,
  free: { top: number; bottom: number } | null,
): Box | null {
  const edge = 4;
  const left = Math.max(edge, thing.x - ROOM);
  const right = Math.min(view.width - edge, thing.x + thing.width + ROOM);
  const top = Math.max(free ? free.top + edge : edge, thing.y - ROOM);
  const bottom = Math.min(free ? free.bottom : view.height - edge, thing.y + thing.height + ROOM);
  if (right - left < 16 || bottom - top < 16) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The card beside the light on the side with room, else in the corner over it. */
export function cardAt(light: Box | null, card: Size, view: View): { x: number; y: number } {
  const maxX = view.width - card.width - GAP;
  const maxY = view.height - card.height - GAP;
  if (!light) {
    return {
      x: Math.round((view.width - card.width) / 2),
      y: Math.round(clamp((view.height - card.height) / 2, GAP, maxY)),
    };
  }
  const beside = clamp(light.y, view.top + GAP, maxY);
  const along = clamp(light.x + light.width / 2 - card.width / 2, GAP, maxX);
  const places = {
    right: { x: light.x + light.width + GAP, y: beside },
    left: { x: light.x - GAP - card.width, y: beside },
    under: { x: along, y: light.y + light.height + GAP },
    over: { x: along, y: light.y - GAP - card.height },
  };
  const fits = ({ x, y }: { x: number; y: number }) =>
    // Never over the bar at the top.
    x >= GAP && x <= maxX && y >= view.top + GAP && y <= maxY;
  const order =
    light.height < LOW
      ? (['under', 'over', 'right', 'left'] as const)
      : (['right', 'left', 'under', 'over'] as const);
  const found = order.map((side) => places[side]).find(fits);
  const at = found ?? { x: maxX, y: maxY };
  return { x: Math.round(at.x), y: Math.round(at.y) };
}
