import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { spokenAudio } from './made-up-audio';
import { hasSound, isTiedToSpeech, listen, type Listened } from './sound';

/**
 * The first two were made by Chrome's own recorder from a captured tab, the others with
 * ffmpeg. The voice is a computer's.
 */
const recording = (name: string) =>
  new Uint8Array(readFileSync(path.join(__dirname, '../../test/fixtures/audio', name)));
const speech = recording('one-line-from-one-second.webm');

describe('listening to a piece', () => {
  it('hears nothing in a tab where nobody spoke', async () => {
    const heard = await listen(recording('silence.webm'));
    expect(heard).toMatchObject({ soundSeconds: 0, speech: [] });
    expect(hasSound(heard)).toBe(false);
  });

  it('finds the seconds in which somebody spoke', async () => {
    const heard = await listen(speech);
    expect(heard?.speech[0]?.start).toBeGreaterThan(0.6);
    expect(heard?.speech[0]?.start).toBeLessThan(1.1);
    expect(heard?.speech.at(-1)?.end).toBeGreaterThan(4.6);
    expect(heard?.speech.at(-1)?.end).toBeLessThan(5.6);
    expect(hasSound(heard)).toBe(true);
  });

  it.each(['room-noise.webm', 'typing.webm'])('hears sound in %s, and no voice', async (name) => {
    const heard = await listen(recording(name));
    expect(hasSound(heard)).toBe(true);
    expect(heard?.speech).toEqual([]);
  });

  it('measures the length itself, whatever was claimed', async () => {
    expect((await listen(recording('room-noise.webm')))?.seconds).toBeCloseTo(10, 0);
    expect((await listen(spokenAudio(['1|2|Hello.'], 30)))?.seconds).toBeCloseTo(30, 0);
  });

  it('takes no piece that holds more sound than a piece may', async () => {
    const minutes = new Uint8Array(
      Buffer.concat(Array.from({ length: 5 }, () => spokenAudio([], 30))),
    );
    expect(await listen(minutes)).toBeNull();
  });

  it('cannot read anything that is not a whole recording, and never breaks on one', async () => {
    const mark = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]);
    for (const bytes of [new Uint8Array(), mark, speech.slice(0, 40)]) {
      expect(await listen(bytes)).toBeNull();
    }
    for (let length = 0; length < 3000; length += 97) await listen(speech.slice(0, length));
    await listen(speech.map((byte, index) => (index % 5 === 0 ? byte ^ 0xff : byte)));
  });
});

describe('words the AI says it heard', () => {
  const heard: Listened = { seconds: 30, soundSeconds: 30, speech: [{ start: 10, end: 14 }] };
  const tied = (startSeconds: number, endSeconds: number, text = 'The team is in Pune.') =>
    isTiedToSpeech(heard, { startSeconds, endSeconds, text });

  it('are tied to speech when most of their time is on it', () => {
    expect(tied(10.5, 13)).toBe(true);
    expect(tied(9, 13)).toBe(true);
  });
  it('are not when somebody spoke at another time, or only a cough was there', () => {
    expect(tied(0, 5)).toBe(false);
    expect(tied(20, 25)).toBe(false);
    expect(tied(0, 30)).toBe(false);
    expect(tied(13.8, 14.2)).toBe(false);
  });
  it('are not when nobody can say that many words in the time', () => {
    expect(tied(11, 12, 'word '.repeat(12))).toBe(false);
  });
  it('are not when the AI gives them no time at all', () => {
    expect(tied(11, 11, 'Yes.')).toBe(false);
  });
});
