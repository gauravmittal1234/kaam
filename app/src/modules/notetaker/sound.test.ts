import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { spokenAudio } from '@/test/notetaker';
import { hasSound, soundIn, wasHeard } from './sound';

/** Both were made by Chrome's own recorder from a captured tab. The voice is a computer's. */
const recording = (name: string) =>
  new Uint8Array(readFileSync(path.join(__dirname, '../../test/fixtures/audio', name)));
const silence = recording('silence.webm');
const speech = recording('one-line-from-one-second.webm');

describe('where a recording has sound', () => {
  it('finds none in a tab where nobody spoke', () => {
    expect(soundIn(silence)).toEqual([]);
    expect(hasSound(soundIn(silence))).toBe(false);
  });

  it('finds the seconds in which somebody did', () => {
    const spans = soundIn(speech);
    expect(spans?.[0]?.start).toBeGreaterThan(0.8);
    expect(spans?.[0]?.start).toBeLessThan(1.1);
    expect(hasSound(spans)).toBe(true);
  });

  it('says it cannot tell, and does not stop anything, when the file is not one it knows', () => {
    for (const bytes of [spokenAudio(['1|2|Hello.']), new Uint8Array(), speech.slice(0, 40)]) {
      expect(soundIn(bytes)).toBeNull();
      expect(hasSound(soundIn(bytes))).toBe(true);
      expect(wasHeard(soundIn(bytes), { startSeconds: 1, endSeconds: 2 })).toBe(true);
    }
  });

  it('survives any broken file', () => {
    for (let length = 0; length < 3000; length += 7) {
      expect(() => soundIn(speech.slice(0, length))).not.toThrow();
    }
    const spoiled = speech.map((byte, index) => (index % 5 === 0 ? byte ^ 0xff : byte));
    expect(() => soundIn(spoiled)).not.toThrow();
  });
});

describe('words the AI says it heard', () => {
  const spans = [{ start: 10, end: 14 }];
  it('are kept where there was sound, with room for rough times', () => {
    expect(wasHeard(spans, { startSeconds: 10.5, endSeconds: 13 })).toBe(true);
    expect(wasHeard(spans, { startSeconds: 15, endSeconds: 17 })).toBe(true);
  });
  it('are not kept where there was only silence', () => {
    expect(wasHeard(spans, { startSeconds: 0, endSeconds: 5 })).toBe(false);
    expect(wasHeard(spans, { startSeconds: 20, endSeconds: 25 })).toBe(false);
  });
});
