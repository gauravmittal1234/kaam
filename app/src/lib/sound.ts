import { OpusDecoder } from 'opus-decoder';
import { wordsOf } from './words';

/**
 * For any recording a person makes in a browser (WebM with Opus). It keeps and knows nothing.
 *
 * Where in a recording somebody may be speaking. Asked to write down silence or noise, the AI
 * can invent a whole conversation (seen with the real service), and both are common here: a
 * call's tab is silent while nobody on the other side speaks, and the microphone hears an
 * empty room while the candidate listens.
 *
 * So the sound is decoded on our side and each moment is asked two things: is it louder than
 * this recording's own background, and does it have the pitch of a voice? That is a test for
 * "could be speech", not proof of it: music passes, and a whisper does not. Words are never
 * thrown away because of it. They are only marked as uncertain (`isTiedToSpeech`).
 */

export interface Span {
  start: number;
  end: number;
}

export interface Listened {
  /** How much sound is in the file, by its own account. Never the sender's claim. */
  seconds: number;
  /** Seconds that are not silence. */
  soundSeconds: number;
  /** Stretches that could be a voice, with a little room on each side. */
  speech: Span[];
  /** Pauses: stretches hardly louder than the background, for a second and a half or more. */
  quiet?: Span[];
}

/** No honest recording sent in one piece holds more sound than this, unless the caller says so. */
const MOST_SECONDS = 120;
/** A computer that slept can leave a hole in a piece's times. Longer than this is no hole. */
const MOST_SPAN_SECONDS = 3600;
const RATE = 8000;
/** A step of 20 ms, judged by the 40 ms that begin with it. */
const STEP = RATE / 50;
const WINDOW = STEP * 2;
/** About -66 dB: nothing understandable is quieter than this. */
const SILENT_LEVEL = 0.0005;
/** Three times (about 10 dB) over the quietest tenth of the recording. */
const OVER_BACKGROUND = 3;
/** The background is not taken for higher than this, or loud speech could hide itself. */
const LOUDEST_BACKGROUND = 0.02;
/** How far a voice repeats itself from one wave to the next. Hiss and clicks do not. */
const VOICED = 0.6;
/** The pitch of voices, 70 to 400 Hz, as distances between waves. */
const SHORTEST_WAVE = RATE / 400;
const LONGEST_WAVE = Math.ceil(RATE / 70);
/** Voiced steps this close together are one stretch: "s", "t" and short stops have no pitch. */
const JOIN_SECONDS = 0.4;
/** A stretch needs this many voiced steps, or it is a click. */
const LEAST_STEPS = 5;
const ROOM_SECONDS = 0.3;

/** Quieter than twice (6 dB over) the background for this long is a pause. */
const PAUSE_OVER_BACKGROUND = 2;
const PAUSE_SECONDS = 1.5;
/** Judged over a tenth of a second, so that one click does not hide a pause. */
const PAUSE_STEPS = 5;

/** Less sound than this in a piece is a click, not a word. */
const LEAST_SOUND_SECONDS = 0.25;
/** Nobody says more words than this in a second. */
const MOST_WORDS_PER_SECOND = 7;

const SEGMENT = 0x18538067;
const CLUSTER = 0x1f43b675;
const CLUSTER_TIME = 0xe7;
const SIMPLE_BLOCK = 0xa3;
const BLOCK_GROUP = 0xa0;
const BLOCK = 0xa1;
/** Opened and read through, rather than stepped over. */
const CONTAINERS = new Set([SEGMENT, CLUSTER, BLOCK_GROUP]);
const LACING = 0x06;

/** A number whose first byte says how long it is. `id` keeps that mark, a size drops it. */
function readNumber(bytes: Uint8Array, at: number, isId: boolean) {
  const first = bytes[at];
  if (!first) return null;
  const length = Math.clz32(first) - 23;
  if (at + length > bytes.length) return null;
  let value = isId ? first : first & (0xff >> length);
  for (let index = 1; index < length; index += 1) value = value * 256 + (bytes[at + index] ?? 0);
  return { value, next: at + length };
}

interface Packet {
  /** Seconds from the start of the file. */
  at: number;
  data: Uint8Array;
}

/** Every packet, or null for a file that does not read cleanly to its end. */
export function packets(bytes: Uint8Array): Packet[] | null {
  const found: Packet[] = [];
  let clusterMs = 0;
  let at = 0;
  while (at < bytes.length) {
    const id = readNumber(bytes, at, true);
    const size = id && readNumber(bytes, id.next, false);
    if (!id || !size) return null;
    at = size.next;
    if (CONTAINERS.has(id.value)) continue;
    const end = at + size.value;
    if (end > bytes.length) return null;
    if (id.value === CLUSTER_TIME) {
      clusterMs = bytes.subarray(at, end).reduce((total, byte) => total * 256 + byte, 0);
    } else if (id.value === SIMPLE_BLOCK || id.value === BLOCK) {
      // One byte of track number, two of time since the cluster began, one of flags.
      if (size.value < 5 || (bytes[at + 3] as number) & LACING) return null;
      const since = new DataView(bytes.buffer, bytes.byteOffset + at + 1, 2).getInt16(0);
      found.push({
        at: Math.max(0, clusterMs + since) / 1000,
        data: bytes.subarray(at + 4, end),
      });
    }
    at = end;
  }
  return found;
}

/** How long one Opus packet plays, from its own first bytes (RFC 6716, section 3.1). */
export function packetSeconds(data: Uint8Array): number {
  const first = data[0] as number;
  const config = first >> 3;
  const frameMs =
    config < 12
      ? ([10, 20, 40, 60][config % 4] as number)
      : config < 16
        ? ([10, 20][config % 2] as number)
        : ([2.5, 5, 10, 20][config % 4] as number);
  const count = first & 3;
  const frames = count === 0 ? 1 : count < 3 ? 2 : (data[1] ?? 0) & 0x3f;
  return (frames * frameMs) / 1000;
}

const levelOf = (samples: Float32Array) =>
  Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

/** The best match of this window with itself, moved by one wave of a voice. */
function pitchOf(samples: Float32Array): number {
  let best = 0;
  for (let lag = SHORTEST_WAVE; lag <= LONGEST_WAVE; lag += 1) {
    let both = 0;
    let one = 0;
    let other = 0;
    for (let index = 0; index + lag < samples.length; index += 1) {
      const a = samples[index] as number;
      const b = samples[index + lag] as number;
      both += a * b;
      one += a * a;
      other += b * b;
    }
    best = Math.max(best, both / (Math.sqrt(one * other) || 1));
  }
  return best;
}

function pausesIn(
  steps: { at: number; level: number }[],
  background: number,
  seconds: number,
): Span[] {
  const most = Math.max(background * PAUSE_OVER_BACKGROUND, SILENT_LEVEL);
  const found: Span[] = [];
  let since: number | null = null;
  const close = (end: number) => {
    if (since !== null && end - since >= PAUSE_SECONDS) found.push({ start: since, end });
    since = null;
  };
  for (let index = 0; index < steps.length; index += PAUSE_STEPS) {
    const group = steps.slice(index, index + PAUSE_STEPS);
    const at = (group[0] as { at: number }).at;
    if (group.reduce((sum, { level }) => sum + level, 0) / group.length <= most) since ??= at;
    else close(at);
  }
  close(seconds);
  return found;
}

/** Listen to one piece, or null when it is not a recording this can read and decode. */
export async function listen(
  bytes: Uint8Array,
  { mostSeconds = MOST_SECONDS }: { mostSeconds?: number } = {},
): Promise<Listened | null> {
  const all = packets(bytes);
  if (!all?.length) return null;
  // Counted before anything is decoded: a changed client could pack hours into five megabytes.
  const playedSeconds = all.reduce((total, packet) => total + packetSeconds(packet.data), 0);
  // Both counts, whichever is longer: a changed client could write either one wrong.
  const seconds = Math.max(playedSeconds, ...all.map((p) => p.at + packetSeconds(p.data)));
  if (playedSeconds > mostSeconds || seconds > MOST_SPAN_SECONDS) return null;
  const decoder = new OpusDecoder({
    sampleRate: RATE,
    channels: 1,
    streamCount: 1,
    coupledStreamCount: 0,
    channelMappingTable: [0],
    preSkip: 0,
  });
  const steps: { at: number; level: number; window: Float32Array }[] = [];
  try {
    await decoder.ready;
    const parts: Float32Array[] = [];
    const starts: { at: number; sample: number }[] = [];
    let total = 0;
    for (const packet of all) {
      const { channelData, errors } = decoder.decodeFrame(packet.data);
      const samples = channelData[0];
      if (errors.length > 0 || !samples?.length) return null;
      starts.push({ at: packet.at, sample: total });
      parts.push(samples);
      total += samples.length;
    }
    const sound = new Float32Array(total);
    for (const [index, part] of parts.entries()) sound.set(part, starts[index]?.sample);
    let current = 0;
    for (let sample = 0; sample + STEP <= total; sample += STEP) {
      while ((starts[current + 1]?.sample ?? Infinity) <= sample) current += 1;
      const start = starts[current] as { at: number; sample: number };
      const window = sound.subarray(sample, sample + WINDOW);
      const level = levelOf(window.subarray(0, STEP));
      steps.push({ at: start.at + (sample - start.sample) / RATE, level, window });
    }
  } catch {
    return null;
  } finally {
    decoder.free();
  }
  const levels = steps.map((step) => step.level).sort((a, b) => a - b);
  const background = Math.min(levels[Math.floor(levels.length / 10)] ?? 0, LOUDEST_BACKGROUND);
  const loudEnough = Math.max(background * OVER_BACKGROUND, SILENT_LEVEL * OVER_BACKGROUND);
  const speech: Span[] = [];
  let open: { start: number; end: number; steps: number } | null = null;
  const close = () => {
    if (open && open.steps >= LEAST_STEPS) {
      const start = Math.max(0, open.start - ROOM_SECONDS);
      const last = speech.at(-1);
      if (last && start <= last.end) last.end = open.end + ROOM_SECONDS;
      else speech.push({ start, end: open.end + ROOM_SECONDS });
    }
    open = null;
  };
  for (const step of steps) {
    if (step.level < loudEnough || pitchOf(step.window) < VOICED) continue;
    const end = step.at + STEP / RATE;
    if (open && step.at - open.end <= JOIN_SECONDS) {
      open.end = end;
      open.steps += 1;
    } else {
      close();
      open = { start: step.at, end, steps: 1 };
    }
  }
  close();
  return {
    seconds,
    soundSeconds: (steps.filter((step) => step.level > SILENT_LEVEL).length * STEP) / RATE,
    speech,
    quiet: pausesIn(steps, background, seconds),
  };
}

/** Whether there is anything to ask the AI about. */
export const hasSound = (listened: Listened | null) =>
  listened !== null && listened.soundSeconds >= LEAST_SOUND_SECONDS;

/**
 * Whether these words can stand as said: most of their time is on something like a voice, and
 * there is enough of it to say them in. The AI's times are rough, so real words can fail this.
 * They are kept, and marked.
 */
export function isTiedToSpeech(
  listened: Listened,
  segment: { startSeconds: number; endSeconds: number; text: string },
): boolean {
  const { startSeconds, endSeconds } = segment;
  const spoken = listened.speech.reduce(
    (total, span) =>
      total + Math.max(0, Math.min(span.end, endSeconds) - Math.max(span.start, startSeconds)),
    0,
  );
  return (
    spoken > 0 &&
    spoken >= (endSeconds - startSeconds) / 2 &&
    wordsOf(segment.text).length <= spoken * MOST_WORDS_PER_SECOND
  );
}
