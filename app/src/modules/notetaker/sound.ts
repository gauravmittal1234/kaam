/**
 * Where a recording has any sound in it. Asked to write down silence, the AI can invent a
 * whole conversation (seen with the real service), and a call's tab is silent whenever nobody
 * on the other side speaks. So silence is never sent, and words placed in silence are dropped.
 *
 * Nothing is decoded: the recorder writes a silent moment as a packet of a few bytes and any
 * sound as one of hundreds. This reads only the packet times and sizes from the WebM file.
 */

export interface Span {
  start: number;
  end: number;
}

/** A silent packet from Chrome's recorder has 8 bytes; the quietest noise tried had 57. */
const SILENT_BYTES = 16;
/** Less sound than this in a piece is a click, not a word. */
const LEAST_SOUND_SECONDS = 0.25;
/** The AI's times are rough. */
const SLACK_SECONDS = 1.5;
/** How long a packet lasts when nothing follows it. */
const LAST_PACKET_SECONDS = 0.06;

const SEGMENT = 0x18538067;
const CLUSTER = 0x1f43b675;
const CLUSTER_TIME = 0xe7;
const SIMPLE_BLOCK = 0xa3;
const BLOCK_GROUP = 0xa0;
const BLOCK = 0xa1;
/** Opened and read through, rather than stepped over. */
const CONTAINERS = new Set([SEGMENT, CLUSTER, BLOCK_GROUP]);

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

/** Every packet, or null for a file that does not read cleanly to its end. */
function packets(bytes: Uint8Array): { at: number; size: number }[] | null {
  const found: { at: number; size: number }[] = [];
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
    } else if ((id.value === SIMPLE_BLOCK || id.value === BLOCK) && size.value >= 4) {
      // One byte of track number, two of time since the cluster began, one of flags.
      const since = new DataView(bytes.buffer, bytes.byteOffset + at + 1, 2).getInt16(0);
      found.push({ at: (clusterMs + since) / 1000, size: size.value - 4 });
    }
    at = end;
  }
  return found;
}

/** The stretches with sound, or null when the file cannot be read this way. */
export function soundIn(bytes: Uint8Array): Span[] | null {
  const all = packets(bytes);
  if (!all?.length) return null;
  const spans: Span[] = [];
  for (const [index, packet] of all.entries()) {
    if (packet.size <= SILENT_BYTES) continue;
    const end = all[index + 1]?.at ?? packet.at + LAST_PACKET_SECONDS;
    const last = spans.at(-1);
    if (last && packet.at - last.end < 0.01) last.end = end;
    else spans.push({ start: packet.at, end });
  }
  return spans;
}

/** Is there anything to write down? Yes when we cannot tell. */
export const hasSound = (spans: Span[] | null): boolean =>
  spans === null ||
  spans.reduce((total, span) => total + span.end - span.start, 0) >= LEAST_SOUND_SECONDS;

/** Was there sound where the AI says these words were spoken? Yes when we cannot tell. */
export const wasHeard = (
  spans: Span[] | null,
  segment: { startSeconds: number; endSeconds: number },
): boolean =>
  spans === null ||
  spans.some(
    (span) =>
      span.start - SLACK_SECONDS <= segment.endSeconds &&
      span.end + SLACK_SECONDS >= segment.startSeconds,
  );
