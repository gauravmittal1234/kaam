import { describe, expect, it } from 'vitest';
import { wheelMove } from './page-first';

const at = {
  delta: 100,
  below: 300,
  pageTop: 0,
  pageLeft: 2000,
  partTop: 0,
  startedAtTop: true,
};

describe('the wheel over a part that scrolls by itself', () => {
  it('moves the page while the part is not all in view', () => {
    expect(wheelMove(at)).toBe(100);
  });
  it('moves the page no further than the part needs', () => {
    expect(wheelMove({ ...at, below: 40 })).toBe(40);
    expect(wheelMove({ ...at, pageLeft: 25 })).toBe(25);
  });
  it('leaves the wheel to the part once it is in view, or the page has ended', () => {
    expect(wheelMove({ ...at, below: -16 })).toBe(0);
    expect(wheelMove({ ...at, below: 0.4 })).toBe(0);
    expect(wheelMove({ ...at, pageLeft: 0 })).toBe(0);
  });
  it('keeps the place of somebody who reads further down in it', () => {
    expect(wheelMove({ ...at, partTop: 250 })).toBe(0);
  });
  it('brings the page back from the top of the part, with a new movement', () => {
    const up = { ...at, delta: -100, pageTop: 500 };
    expect(wheelMove(up)).toBe(-100);
    expect(wheelMove({ ...up, pageTop: 30 })).toBe(-30);
    expect(wheelMove({ ...up, partTop: 80 })).toBe(0);
    expect(wheelMove({ ...up, startedAtTop: false })).toBe(0);
    expect(wheelMove({ ...up, pageTop: 0 })).toBe(0);
  });
});
