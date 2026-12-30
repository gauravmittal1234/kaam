import { describe, expect, it } from 'vitest';
import { cardAt, footUnder, freeArea, isDocked, lightOf, scrollBy, type Box } from './place';

const DESK = { width: 1440, height: 900, top: 56, foot: 0 };
const PHONE = { width: 390, height: 812, top: 52, foot: 56 };
const CARD = { width: 400, height: 300 };
const inside = ({ x, y }: { x: number; y: number }, view = DESK) =>
  x >= 16 && y >= 16 && x + CARD.width <= view.width - 16 && y + CARD.height <= view.height - 16;
const covers = (at: { x: number; y: number }, light: Box) =>
  at.x < light.x + light.width &&
  at.x + CARD.width > light.x &&
  at.y < light.y + light.height &&
  at.y + CARD.height > light.y;

describe('where the card stands', () => {
  it.each<[string, Box]>([
    ['a row at the left', { x: 140, y: 250, width: 430, height: 180 }],
    ['a panel at the right', { x: 900, y: 200, width: 400, height: 500 }],
    ['a tab at the top', { x: 990, y: 4, width: 100, height: 60 }],
    ['a button near the foot', { x: 600, y: 820, width: 120, height: 50 }],
  ])('beside %s, inside the window and not over it', (_, light) => {
    const at = cardAt(light, CARD, DESK);
    expect(inside(at)).toBe(true);
    expect(covers(at, light)).toBe(false);
  });

  it('in the corner when nothing is free, and in the middle with nothing lit', () => {
    const wide = { x: 100, y: 60, width: 1240, height: 830 };
    expect(cardAt(wide, CARD, DESK)).toEqual({ x: 1024, y: 584 });
    const tall = { x: 148, y: 340, width: 1144, height: 540 };
    expect(cardAt(tall, CARD, DESK), 'not over the bar').toEqual({ x: 1024, y: 584 });
    expect(cardAt(null, CARD, DESK)).toEqual({ x: 520, y: 300 });
  });

  it('at the foot of a phone, and of a window made small by zoom', () => {
    expect(isDocked(PHONE)).toBe(true);
    expect(isDocked({ width: 720, height: 450 })).toBe(true);
    expect(isDocked(DESK)).toBe(false);
  });

  it('above a lit thing that is pinned to the foot, never on it', () => {
    const button = { x: 4, y: 690, width: 382, height: 60 };
    expect(footUnder(PHONE, button, true)).toBe(122);
    expect(footUnder(PHONE, button, false)).toBe(56);
    expect(footUnder(PHONE, { ...button, y: 4 }, true)).toBe(56);
  });
});

describe('bringing the thing into the light', () => {
  const free = freeArea(PHONE, 200);
  it('leaves room for the docked card and both bars', () => {
    expect(free).toEqual({ top: 52, bottom: 540 });
  });
  it('scrolls only when it has to, and shows the start of what is too tall', () => {
    expect(scrollBy({ x: 0, y: 100, width: 300, height: 200 }, free)).toBe(0);
    const by = scrollBy({ x: 0, y: 900, width: 300, height: 200 }, free);
    expect(900 - by).toBeGreaterThanOrEqual(68);
    expect(1100 - by).toBeLessThanOrEqual(524);
    expect(scrollBy({ x: 0, y: 700, width: 300, height: 2000 }, free)).toBe(632);
  });
  it('lights no more than is free, and nothing that is out of sight', () => {
    const light = lightOf({ x: 0, y: 60, width: 390, height: 2000 }, PHONE, free)!;
    expect(light.y).toBeGreaterThanOrEqual(52);
    expect(light.y + light.height).toBeLessThanOrEqual(540);
    expect(light.x + light.width).toBeLessThanOrEqual(390);
    expect(lightOf({ x: 0, y: 2000, width: 390, height: 50 }, PHONE, free)).toBeNull();
  });
});
