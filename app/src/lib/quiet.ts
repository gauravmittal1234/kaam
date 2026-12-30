import { packets, packetSeconds, type Span } from './sound';
import { writeWebm } from './webm';

/**
 * Leave the silence out of a recording before the AI hears it. Sound is paid for by the second,
 * and each side of a conversation is silent for about as long as the other one speaks. Only
 * what `listen` found quiet is cut, never what it merely took for no voice, and a little of
 * each pause stays so that sentences keep their ends.
 */

/** What stays of a pause, half at each side. */
const KEPT_SECONDS = 0.6;
/** Saving less than this is not worth a second copy of the sound. */
const LEAST_SAVED = 0.1;

export interface Shortened {
  audio: Uint8Array;
  seconds: number;
  /** A time in the shortened sound, as the time in the recording. */
  original: (seconds: number, edge: 'start' | 'end') => number;
}

export function withoutQuiet(audio: Uint8Array, quiet: Span[], seconds: number): Shortened | null {
  const cuts = quiet
    .map(({ start, end }) => ({ start: start + KEPT_SECONDS / 2, end: end - KEPT_SECONDS / 2 }))
    .filter(({ start, end }) => end > start);
  const all = packets(audio);
  if (!all?.length || cuts.length === 0) return null;
  const kept: { at: number; from: number; length: number; data: Uint8Array }[] = [];
  let length = 0;
  for (const { at, data } of all) {
    const lasts = packetSeconds(data);
    if (cuts.some((cut) => at >= cut.start && at + lasts <= cut.end)) continue;
    kept.push({ at: length, from: at, length: lasts, data });
    length += lasts;
  }
  if (kept.length === 0 || length > seconds * (1 - LEAST_SAVED)) return null;
  return {
    audio: writeWebm(kept, length),
    seconds: length,
    original(time, edge) {
      // At a cut one moment is two: a sentence starts after the pause and ends before it.
      const isIn = (each: (typeof kept)[number]) =>
        edge === 'start'
          ? time < each.at + each.length - 1e-6
          : time <= each.at + each.length + 1e-6;
      const piece = kept.find(isIn) ?? kept.at(-1);
      if (!piece) return time;
      return piece.from + Math.min(Math.max(0, time - piece.at), piece.length);
    },
  };
}
