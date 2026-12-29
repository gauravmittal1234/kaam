import { describe, expect, it } from 'vitest';
import { parseUnsaved, sweepUnsaved, unsavedKey, withOpening } from './unsaved';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

function memory(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (at: number) => [...map.keys()][at] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}
const kept = (at = NOW) => JSON.stringify({ texts: { body: 'Hello' }, base: '1', at });

describe('text that is not saved yet', () => {
  it('comes back as it was, and anything else is nothing', () => {
    expect(parseUnsaved(kept(), NOW)).toEqual({ texts: { body: 'Hello' }, base: '1', at: NOW });
    expect(parseUnsaved(kept(NOW - 31 * DAY), NOW)).toBeNull();
    for (const bad of [null, '', '{', 'null', '{"texts":{"body":1},"base":"1","at":1}'])
      expect(parseUnsaved(bad, NOW)).toBeNull();
  });

  it('is gone for the next person on this browser, and at sign-out for everybody', () => {
    const store = memory({
      [unsavedKey(1, 'pitch:9')]: kept(),
      [unsavedKey(11, 'pitch:9')]: kept(),
      [unsavedKey(1, 'old')]: kept(NOW - 40 * DAY),
      'rolish-read-9': 'resume.1',
    });
    sweepUnsaved(store, 1, NOW);
    expect([...store.map.keys()]).toEqual([unsavedKey(1, 'pitch:9'), 'rolish-read-9']);
    sweepUnsaved(store, null, NOW);
    expect([...store.map.keys()]).toEqual(['rolish-read-9']);
  });
});

describe('the line of greeting the program writes', () => {
  it('follows who gets the email, and a line of their own stays', () => {
    expect(withOpening('Hello,\n\nMy words', 'Hello,', 'Hi Priya,')).toBe('Hi Priya,\n\nMy words');
    expect(withOpening('Dear Priya,\n\nMy words', 'Hello,', 'Hi Priya,')).toBe(
      'Dear Priya,\n\nMy words',
    );
  });
});
