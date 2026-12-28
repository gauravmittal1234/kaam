import { expect, it } from 'vitest';
import { Gate } from './gate';

it('runs so many at once, lets a few wait, and turns the rest away', async () => {
  const gate = new Gate(2, 1, () => new Error('busy'));
  const ends: (() => void)[] = [];
  const work = () => new Promise<string>((resolve) => ends.push(() => resolve('done')));
  const first = [gate.run(work), gate.run(work), gate.run(work)];
  await Promise.resolve();
  expect(ends).toHaveLength(2);
  await expect(gate.run(work)).rejects.toThrow('busy');
  ends[0]?.();
  expect(await first[0]).toBe('done');
  await new Promise((resolve) => setTimeout(resolve));
  expect(ends).toHaveLength(3);
  ends.slice(1).forEach((end) => end());
  expect(await Promise.all(first)).toEqual(['done', 'done', 'done']);
  // One that fails gives its place back.
  await expect(gate.run(() => Promise.reject(new Error('no')))).rejects.toThrow('no');
  expect(await Promise.all([gate.run(async () => 1), gate.run(async () => 2)])).toEqual([1, 2]);
});
