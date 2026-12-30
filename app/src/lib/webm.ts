/**
 * A small WebM writer for Opus sound, one voice wide. It makes the same kind of file a browser's
 * own recorder makes. Used on both sides: a page puts a person's own file into pieces with it,
 * and the server leaves out the silence before it asks for the words.
 */

export interface SoundPacket {
  /** Seconds from the start of the file. */
  at: number;
  data: Uint8Array;
}

const text = (value: string) => new TextEncoder().encode(value);

function joined(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const whole = (value: number, bytes: number) =>
  Uint8Array.from(
    { length: bytes },
    (_, index) => Math.floor(value / 256 ** (bytes - 1 - index)) % 256,
  );

/** One element: its name, its length in four bytes, and what is in it. */
function element(id: number, ...content: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const inside = joined(content);
  const idBytes = id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1;
  return joined([whole(id, idBytes), whole(0x10000000 + inside.length, 4), inside]);
}

function float64(value: number): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value);
  return bytes;
}

/** Opus always counts in 48,000 steps a second, whatever it was recorded at. */
const OPUS_RATE = 48_000;
const PRE_SKIP = 312;
const OPUS_HEAD = joined([
  text('OpusHead'),
  // Version 1, one channel, then two bytes to skip, four of rate, two of gain, lowest first.
  new Uint8Array([1, 1, PRE_SKIP & 0xff, PRE_SKIP >> 8, 0x80, 0xbb, 0, 0, 0, 0, 0]),
]);

/** A block's time is two bytes from the start of its cluster. */
const CLUSTER_MS = 10_000;

export function writeWebm(packets: SoundPacket[], seconds: number): Uint8Array<ArrayBuffer> {
  const clusters: { startMs: number; blocks: Uint8Array[] }[] = [];
  for (const { at, data } of packets) {
    const ms = Math.round(at * 1000);
    let cluster = clusters.at(-1);
    if (!cluster || ms - cluster.startMs >= CLUSTER_MS) {
      cluster = { startMs: ms, blocks: [] };
      clusters.push(cluster);
    }
    const head = new Uint8Array([0x81, 0, 0, 0x80]);
    new DataView(head.buffer).setInt16(1, ms - cluster.startMs);
    cluster.blocks.push(element(0xa3, head, data));
  }
  return joined([
    element(
      0x1a45dfa3,
      element(0x4286, whole(1, 1)),
      element(0x42f7, whole(1, 1)),
      element(0x42f2, whole(4, 1)),
      element(0x42f3, whole(8, 1)),
      element(0x4282, text('webm')),
      element(0x4287, whole(4, 1)),
      element(0x4285, whole(2, 1)),
    ),
    element(
      0x18538067,
      element(
        0x1549a966,
        element(0x2ad7b1, whole(1_000_000, 3)),
        element(0x4489, float64(seconds * 1000)),
        element(0x4d80, text('rolish')),
        element(0x5741, text('rolish')),
      ),
      element(
        0x1654ae6b,
        element(
          0xae,
          element(0xd7, whole(1, 1)),
          element(0x73c5, whole(1, 1)),
          element(0x83, whole(2, 1)),
          element(0x86, text('A_OPUS')),
          element(0x56aa, whole(Math.round((PRE_SKIP / OPUS_RATE) * 1e9), 4)),
          element(0x56bb, whole(80_000_000, 4)),
          element(0x63a2, OPUS_HEAD),
          element(0xe1, element(0xb5, float64(OPUS_RATE)), element(0x9f, whole(1, 1))),
        ),
      ),
      ...clusters.map(({ startMs, blocks }) =>
        element(0x1f43b675, element(0xe7, whole(startMs, 4)), ...blocks),
      ),
    ),
  ]);
}
