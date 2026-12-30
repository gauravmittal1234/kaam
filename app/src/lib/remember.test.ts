import { expect, it, vi } from 'vitest';
import { remember } from './remember';

it('works each text out once, a null answer too, and holds no more than it may', () => {
  const work = vi.fn((text: string) => (text === 'none' ? null : text.length));
  const ask = remember(work, 2);
  expect([ask('one'), ask('one'), ask('none'), ask('none')]).toEqual([3, 3, null, null]);
  expect(work).toHaveBeenCalledTimes(2);
  expect(ask('three')).toBe(5);
  expect(ask('one')).toBe(3);
  expect(work).toHaveBeenCalledTimes(4);
});
