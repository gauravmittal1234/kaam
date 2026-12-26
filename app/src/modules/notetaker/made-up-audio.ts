import { readFileSync } from 'node:fs';
import path from 'node:path';
import { packets } from './sound';

/**
 * Made-up recordings for tests: real WebM and Opus, so the listening in `sound.ts` runs on
 * them as it does on a real one. What the fake AI should "hear" is written into a part of the
 * file that players step over, one line per sentence as `start|end|words` (see
 * `adapters/fakes/notetaker-responders.ts`). A computer's voice sounds at those seconds.
 */

const fixture = (name: string) =>
  packets(new Uint8Array(readFileSync(path.join(__dirname, '../../test/fixtures/audio', name)))) ??
  [];
// The voice speaks all through these seconds of the file.
const voice = fixture('one-line-from-one-second.webm').filter(({ at }) => at >= 1 && at < 4.8);
const quiet = fixture('silence.webm').at(-1);

/** What Chrome puts into one packet. */
const PACKET_MS = 60;

const MARK = [0x1a, 0x45, 0xdf, 0xa3];
const VOID = [0xec];
const SEGMENT = [0x18, 0x53, 0x80, 0x67];
const CLUSTER = [0x1f, 0x43, 0xb6, 0x75];
const CLUSTER_TIME = [0xe7];
const SIMPLE_BLOCK = [0xa3];

/** One part of the file: its name, its length in four bytes, and what is in it. */
function part(name: number[], content: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(name.length + 4 + content.length);
  bytes.set(name);
  new DataView(bytes.buffer).setUint32(name.length, 0x10000000 + content.length);
  bytes.set(content, name.length + 4);
  return bytes;
}

/** At most 32 seconds: times in one stretch of a WebM file go no further. */
export function spokenAudio(lines: string[], seconds = 30): Uint8Array<ArrayBuffer> {
  const spans = lines.map((line) => line.split('|').slice(0, 2).map(Number));
  const blocks: Uint8Array[] = [];
  for (let ms = 0, spoken = 0; ms < seconds * 1000; ms += PACKET_MS) {
    const isSpeech = spans.some(
      ([start, end]) => ms >= Number(start) * 1000 && ms < Number(end) * 1000,
    );
    const packet = isSpeech ? voice[spoken++ % voice.length] : quiet;
    if (!packet) throw new Error('The recordings this is made from cannot be read.');
    blocks.push(
      part(SIMPLE_BLOCK, new Uint8Array([0x81, ms >> 8, ms & 0xff, 0x80, ...packet.data])),
    );
  }
  const cluster = Buffer.concat([part(CLUSTER_TIME, new Uint8Array([0])), ...blocks]);
  return new Uint8Array(
    Buffer.concat([
      part(MARK, new Uint8Array()),
      part(VOID, new TextEncoder().encode(`\n${lines.join('\n')}\n`)),
      part(SEGMENT, part(CLUSTER, cluster)),
    ]),
  );
}
