import { LIMITS } from '../contract';
import { FILE_BYTES, FILE_SECONDS } from '../page-contract';
import { writeWebm, type SoundPacket } from '@/lib/webm';

/**
 * A recording the person already has, opened on their own device and put into the same small
 * pieces a recording makes. Only the sound leaves the device: of a video, the picture is never
 * read, and the file itself is not sent.
 */

const RATE = 16_000;

export type FileProblem = 'too_big' | 'too_long' | 'no_sound' | 'unreadable' | 'unsupported';
export class BadFile extends Error {
  constructor(readonly problem: FileProblem) {
    super(problem);
    this.name = 'BadFile';
  }
}

export const canReadFiles = () =>
  typeof AudioEncoder !== 'undefined' && typeof OfflineAudioContext !== 'undefined';

export async function openFile(file: File): Promise<{ seconds: number; samples: Float32Array }> {
  if (!canReadFiles()) throw new BadFile('unsupported');
  if (file.size > FILE_BYTES) throw new BadFile('too_big');
  let sound: AudioBuffer;
  try {
    sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new BadFile('unreadable');
  }
  if (sound.duration > FILE_SECONDS) throw new BadFile('too_long');
  if (sound.duration < 1) throw new BadFile('no_sound');
  // One voice wide: every channel hears the same room.
  const samples = sound.getChannelData(0);
  for (let channel = 1; channel < sound.numberOfChannels; channel += 1) {
    const other = sound.getChannelData(channel);
    for (let at = 0; at < samples.length; at += 1) {
      samples[at] = (samples[at] as number) + (other[at] as number);
    }
  }
  if (sound.numberOfChannels > 1) {
    for (let at = 0; at < samples.length; at += 1) {
      samples[at] = (samples[at] as number) / sound.numberOfChannels;
    }
  }
  return { seconds: sound.duration, samples };
}

const CONFIG = {
  codec: 'opus',
  sampleRate: RATE,
  numberOfChannels: 1,
  bitrate: 32_000,
  opus: { frameDuration: 60_000 },
} as AudioEncoderConfig;

async function encode(samples: Float32Array): Promise<SoundPacket[]> {
  const packets: SoundPacket[] = [];
  let failure: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({ at: Math.max(0, chunk.timestamp) / 1e6, data });
    },
    error: (error) => (failure = error),
  });
  encoder.configure(CONFIG);
  encoder.encode(
    new AudioData({
      format: 'f32-planar',
      sampleRate: RATE,
      numberOfFrames: samples.length,
      numberOfChannels: 1,
      timestamp: 0,
      data: samples as Float32Array<ArrayBuffer>,
    }),
  );
  await encoder.flush();
  encoder.close();
  if (failure) throw new BadFile('unreadable');
  return packets;
}

export async function* piecesOf(samples: Float32Array, onDone: (share: number) => void) {
  const size = LIMITS.chunkSeconds * RATE;
  for (let from = 0; from < samples.length; from += size) {
    const part = samples.slice(from, from + size);
    const seconds = part.length / RATE;
    const bytes = writeWebm(await encode(part), seconds).buffer;
    yield {
      startMs: Math.round((from / RATE) * 1000),
      durationMs: Math.max(1, Math.round(seconds * 1000)),
      bytes,
    };
    onDone(Math.min(1, (from + size) / samples.length));
  }
}
