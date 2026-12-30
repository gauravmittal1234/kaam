import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { withoutQuiet } from './quiet';
import { listen, packets } from './sound';
import { writeWebm } from './webm';

const recording = (name: string) =>
  new Uint8Array(readFileSync(path.join(__dirname, '../test/fixtures/audio', name)));
const voice = recording('one-line-from-one-second.webm');
const silence = recording('silence.webm');

/** The voice, a pause of twenty seconds, and the voice again. */
function talk() {
  const said = (packets(voice) ?? []).filter(({ at }) => at >= 1 && at < 4.8);
  const still = (packets(silence) ?? []).at(-1) as { data: Uint8Array };
  const all: { at: number; data: Uint8Array }[] = [];
  for (let ms = 0; ms < 28_000; ms += 60) {
    const at = ms / 1000;
    const since = at < 4 ? at : at >= 24 ? at - 24 : -1;
    const data = since >= 0 ? said[Math.floor(since / 0.06) % said.length]?.data : still.data;
    all.push({ at, data: data ?? still.data });
  }
  return writeWebm(all, 28);
}

describe('leaving the silence out', () => {
  it('writes a file that reads back the same', async () => {
    const sound = talk();
    expect(packets(sound)).toHaveLength(467);
    expect((await listen(sound))?.seconds).toBeCloseTo(28, 0);
  });

  it('cuts the pause, keeps the words, and knows where each moment was', async () => {
    const sound = talk();
    const heard = await listen(sound);
    const short = withoutQuiet(sound, heard?.quiet ?? [], heard?.seconds ?? 0);
    expect(short?.seconds).toBeGreaterThan(8);
    expect(short?.seconds).toBeLessThan(10);
    const again = await listen(short?.audio ?? new Uint8Array());
    const spoken = (spans = heard?.speech) =>
      (spans ?? []).reduce((sum, { start, end }) => sum + end - start, 0);
    expect(spoken(again?.speech)).toBeGreaterThan(spoken() - 1);
    expect(short?.original(1, 'start')).toBeCloseTo(1, 1);
    // A second before the end of the short one is a second before the end of the long one.
    expect(short?.original((short?.seconds ?? 0) - 1, 'start')).toBeCloseTo(27, 0);
  });

  it('leaves a recording without pauses as it is', async () => {
    const heard = await listen(voice);
    expect(withoutQuiet(voice, [], heard?.seconds ?? 0)).toBeNull();
  });

  it('never takes noise for a pause it may cut away with a voice in it', async () => {
    for (const name of ['typing.webm', 'one-line-from-one-second.webm']) {
      const heard = await listen(recording(name));
      for (const pause of heard?.quiet ?? []) {
        expect(
          heard?.speech.some((s) => s.start + 0.3 < pause.end && s.end - 0.3 > pause.start),
        ).toBe(false);
      }
    }
  });
});
