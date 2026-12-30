import { wordsOf } from '@/lib/words';
import type { LlmTranscript } from '@/ports/llm';
import type { ChunkRow, SegmentRow } from './queries';

/**
 * Two sides of a call, each in pieces, made into one transcript. There are two speakers
 * only, known from which side the sound came from: "You" (the microphone) and "Others"
 * (the call). In a room one microphone hears everybody, so a line there is "Someone" until the
 * candidate says who it was. Nobody is told apart by voice, and no name is guessed.
 */

export type Speaker = 'You' | 'Others' | 'Someone';
export type GapReason = 'missing' | 'unreadable' | 'expired' | 'limit' | 'paused';

/**
 * Why words are shown but never used for notes. "uncertain": no clear speech was found at
 * their time, so the AI may have made them up. "echo": the microphone's copy of the others.
 */
export type Mark = 'uncertain' | 'echo';

export type TranscriptEntry =
  | {
      type: 'turn';
      speaker: Speaker;
      atMs: number;
      text: string;
      mark: Mark | null;
      /** A name the candidate typed for this line. */
      name?: string | null;
      /** Its sentences, so that one can be put right. */
      parts?: { id: number; atMs: number; text: string; isCorrected: boolean }[];
    }
  | {
      type: 'gap';
      whose: 'You' | 'Others' | 'everyone';
      reason: GapReason;
      atMs: number;
      endMs: number;
    };

const PAUSE_MS = 5000;
/** A new paragraph after this much quiet, or this much text, from one speaker. */
const TURN_QUIET_MS = 20_000;
const TURN_CHARS = 700;
const SOMEONE_QUIET_MS = 700;
const ECHO_WINDOW_MS = 2000;
const ECHO_MIN_WORDS = 5;
const ECHO_SHARE = 0.85;

const sideOf = (track: 'tab' | 'mic'): 'You' | 'Others' => (track === 'mic' ? 'You' : 'Others');
export const speakerOf = (segment: Pick<SegmentRow, 'track' | 'side' | 'isRoom'>): Speaker =>
  segment.side === 'you'
    ? 'You'
    : segment.side === 'others'
      ? 'Others'
      : segment.isRoom
        ? 'Someone'
        : sideOf(segment.track);

export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(total % 60)}`
    : `${minutes}:${two(total % 60)}`;
}

/** One line, no control characters. A spoken "new line" must not start a line of its own. */
export const oneLine = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Words only, for comparing speech: case and punctuation are the transcriber's choice. */
export { wordsOf };

/** What the AI heard in one piece, with times from the start of the recording. */
export function cleanSegments(
  chunk: { startMs: number; durationMs: number },
  heard: LlmTranscript,
  isTied: (segment: LlmTranscript['segments'][number]) => boolean,
): { startMs: number; endMs: number; text: string; isUncertain: boolean }[] {
  const inside = (seconds: number) =>
    chunk.startMs + Math.min(Math.max(0, Math.round(seconds * 1000)), chunk.durationMs);
  return heard.segments
    .map((segment) => {
      const startMs = inside(segment.startSeconds);
      return {
        startMs,
        endMs: Math.max(startMs, inside(segment.endSeconds)),
        text: oneLine(segment.text).slice(0, 5000),
        isUncertain: !isTied(segment),
      };
    })
    .filter((segment) => segment.text !== '')
    .sort((a, b) => a.startMs - b.startMs);
}

/** Length of the longest run of words, in order but not necessarily together, in both. */
function sharedInOrder(a: string[], b: string[]): number {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const word of a) {
    const next = [0];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] =
        word === b[j - 1]
          ? (row[j - 1] as number) + 1
          : Math.max(row[j] as number, next[j - 1] as number);
    }
    row = next;
  }
  return row[b.length] as number;
}

/**
 * Without headphones the microphone hears the call too, and the other side would show up
 * as the candidate's own words. A microphone sentence that says what the call said at the
 * same moment is that echo. Short ones ("okay, sure") are left: people do say them together.
 */
export function echoIds(all: SegmentRow[]): number[] {
  const segments = all.filter((segment) => !segment.isUncertain);
  const calls = segments.filter((segment) => segment.track === 'tab');
  return segments
    .filter((segment) => {
      if (segment.track !== 'mic') return false;
      const words = wordsOf(segment.text);
      if (words.length < ECHO_MIN_WORDS) return false;
      const near = calls
        .filter(
          (call) =>
            call.startMs <= segment.endMs + ECHO_WINDOW_MS &&
            call.endMs >= segment.startMs - ECHO_WINDOW_MS,
        )
        .flatMap((call) => wordsOf(call.text));
      return sharedInOrder(words, near) / words.length >= ECHO_SHARE;
    })
    .map((segment) => segment.id);
}

export interface Turn {
  speaker: Speaker;
  atMs: number;
  mark: Mark | null;
  segments: SegmentRow[];
}

/** One speaker's sentences in a row. `breaks` are times a turn may not run across. */
function allTurns(segments: SegmentRow[], breaks: number[]): Turn[] {
  const echoes = new Set(echoIds(segments));
  const turns: Turn[] = [];
  const ordered = [...segments].sort((a, b) => a.startMs - b.startMs || a.id - b.id);
  for (const segment of ordered) {
    const mark = segment.isUncertain ? 'uncertain' : echoes.has(segment.id) ? 'echo' : null;
    const turn = turns.at(-1);
    const last = turn?.segments.at(-1);
    const isSame =
      turn &&
      last &&
      turn.speaker === speakerOf(segment) &&
      (last.speakerName ?? null) === (segment.speakerName ?? null) &&
      // In a room a pause is the only sign that somebody else may have begun.
      (turn.speaker !== 'Someone' || segment.startMs - last.endMs <= SOMEONE_QUIET_MS) &&
      turn.mark === mark &&
      segment.startMs - last.endMs <= TURN_QUIET_MS &&
      turn.segments.reduce((sum, item) => sum + item.text.length, 0) < TURN_CHARS &&
      !breaks.some((at) => at > last.startMs && at <= segment.startMs);
    if (isSame) turn.segments.push(segment);
    else {
      turns.push({
        speaker: speakerOf(segment),
        atMs: segment.startMs,
        mark,
        segments: [segment],
      });
    }
  }
  return turns;
}

/** What notes may rest on: the turns without a mark. */
export const turnsOf = (segments: SegmentRow[]): Turn[] => {
  const echoes = new Set(echoIds(segments));
  return allTurns(
    segments.filter((segment) => !segment.isUncertain && !echoes.has(segment.id)),
    [],
  );
};

export const textOf = (turn: Turn) => turn.segments.map((segment) => segment.text).join(' ');

type Gap = Extract<TranscriptEntry, { type: 'gap' }>;

function gapsOf(track: 'tab' | 'mic', all: ChunkRow[], chunkMs: number): Gap[] {
  const chunks = all.filter((chunk) => chunk.track === track).sort((a, b) => a.seq - b.seq);
  const gaps: Gap[] = [];
  const add = (reason: GapReason, atMs: number, endMs: number) => {
    const last = gaps.at(-1);
    if (last?.reason === reason && atMs - last.endMs <= PAUSE_MS) last.endMs = endMs;
    else gaps.push({ type: 'gap', whose: sideOf(track), reason, atMs, endMs });
  };
  // Where the last piece ended, and how many pieces since then never arrived.
  let endMs = 0;
  let lost = 0;
  for (const chunk of chunks) {
    if (chunk.startMs === null || chunk.durationMs === null) {
      lost += 1;
      continue;
    }
    if (lost > 0) add('missing', endMs, Math.max(endMs, chunk.startMs));
    else if (chunk.startMs - endMs > PAUSE_MS) add('paused', endMs, chunk.startMs);
    lost = 0;
    const end = chunk.startMs + chunk.durationMs;
    if (chunk.status === 'failed') add(chunk.failure ?? 'unreadable', chunk.startMs, end);
    else if (chunk.status === 'missing') add('missing', chunk.startMs, end);
    endMs = Math.max(endMs, end);
  }
  if (lost > 0) add('missing', endMs, endMs + lost * chunkMs);
  return gaps;
}

export function buildTranscript(
  segments: SegmentRow[],
  chunks: ChunkRow[],
  chunkSeconds: number,
  /** One microphone for everybody: its gaps are nobody's side. */
  isOneTrack = false,
): TranscriptEntry[] {
  const others = gapsOf('tab', chunks, chunkSeconds * 1000);
  const gaps = gapsOf('mic', chunks, chunkSeconds * 1000).map((gap): Gap => {
    // The same hole on both sides is one hole.
    const twin = others.findIndex(
      (other) =>
        other.reason === gap.reason &&
        Math.abs(other.atMs - gap.atMs) <= 2000 &&
        Math.abs(other.endMs - gap.endMs) <= 2000,
    );
    if (twin < 0) return isOneTrack ? { ...gap, whose: 'everyone' } : gap;
    others.splice(twin, 1);
    return { ...gap, whose: 'everyone' };
  });
  gaps.push(...others);
  const turns = allTurns(
    segments,
    gaps.map((gap) => gap.atMs),
  ).map((turn): TranscriptEntry => ({
    type: 'turn',
    speaker: turn.speaker,
    atMs: turn.atMs,
    text: textOf(turn),
    mark: turn.mark,
    name: turn.segments[0]?.speakerName ?? null,
    parts: turn.segments.map((segment) => ({
      id: segment.id,
      atMs: segment.startMs,
      text: segment.text,
      isCorrected: segment.isCorrected ?? false,
    })),
  }));
  return [...gaps, ...turns].sort((a, b) => a.atMs - b.atMs);
}
