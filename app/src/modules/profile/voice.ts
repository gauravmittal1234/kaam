import { randomBytes } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { getLiveVoiceIntro, getOwnVoiceIntro, replaceVoiceIntro } from './queries';
import { LIMITS, type VoiceIntroSummary } from './types';

/**
 * The candidate's own recorded voice intro, 20 to 60 seconds. One at a time; saving
 * a new one replaces the old. For now only its owner can play it back.
 */

interface AudioKind {
  /** What we store and serve. Never the uploader's own string. */
  contentType: string;
  extension: string;
  matches: (bytes: Uint8Array) => boolean;
}

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

const AUDIO_KINDS: Record<string, AudioKind> = {
  'audio/webm': {
    contentType: 'audio/webm',
    extension: 'webm',
    matches: (bytes) => startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3]),
  },
  'audio/mp4': {
    contentType: 'audio/mp4',
    extension: 'm4a',
    matches: (bytes) => startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4),
  },
  'audio/ogg': {
    contentType: 'audio/ogg',
    extension: 'ogg',
    matches: (bytes) => startsWith(bytes, [0x4f, 0x67, 0x67, 0x53]),
  },
};

/** The recording formats browsers produce that we accept. */
export const VOICE_CONTENT_TYPES = Object.keys(AUDIO_KINDS);

const MIN_BYTES = 1024;

/** What a browser's recording really is, or null when its bytes are not what it says. */
export function audioKindOf(
  bytes: Uint8Array,
  declaredType: string,
): Pick<AudioKind, 'contentType' | 'extension'> | null {
  const declared = declaredType.split(';')[0]?.trim().toLowerCase() ?? '';
  const kind = AUDIO_KINDS[declared];
  return kind && bytes.length >= MIN_BYTES && kind.matches(bytes) ? kind : null;
}

async function removeAudio(keys: string[]): Promise<void> {
  const { storage } = getPorts();
  for (const key of keys) {
    await storage.remove(key).catch((error: unknown) => {
      getLogger().warn('voice.file_not_removed', { err: error });
    });
  }
}

const summary = ({ storageKey: _key, ...rest }: VoiceIntroSummary & { storageKey: string }) => rest;

export async function saveVoiceIntro(
  userId: number,
  input: { bytes: Uint8Array; contentType: string; durationSeconds: number },
): Promise<VoiceIntroSummary> {
  const kind = audioKindOf(input.bytes, input.contentType);
  if (!kind) {
    throw errors.validation('That recording could not be used. Record it again.');
  }
  if (input.bytes.length > LIMITS.voiceBytes) {
    throw errors.validation('That recording is too large. Record a shorter one.');
  }
  // The length is measured in the browser; the server can only hold it to the limits.
  const seconds = Math.round(input.durationSeconds);
  if (!Number.isFinite(seconds) || seconds < LIMITS.voiceMinSeconds) {
    throw errors.validation('Record at least 20 seconds.');
  }
  if (seconds > LIMITS.voiceMaxSeconds) {
    throw errors.validation('Keep it to 60 seconds or less.');
  }

  const storageKey = `voice/${userId}/${randomBytes(16).toString('hex')}.${kind.extension}`;
  await getPorts().storage.put(storageKey, input.bytes, { contentType: kind.contentType });
  let retiredKeys: string[];
  try {
    const replaced = await replaceVoiceIntro(
      userId,
      {
        storageKey,
        contentType: kind.contentType,
        byteSize: input.bytes.length,
        durationSeconds: seconds,
      },
      { maxPerDay: LIMITS.voiceSavesPerDay },
    );
    if (replaced === 'over_daily_limit') {
      throw errors.rateLimited('You have saved a lot of recordings today. Try again tomorrow.');
    }
    ({ retiredKeys } = replaced);
  } catch (error) {
    await removeAudio([storageKey]);
    throw error;
  }
  await removeAudio(retiredKeys);
  await recordAudit({
    actorUserId: userId,
    action: 'voice_intro.saved',
    subjectType: 'voice_intro',
    detail: { seconds, bytes: input.bytes.length, replaced: retiredKeys.length > 0 },
  });
  const saved = await getLiveVoiceIntro(userId);
  if (!saved) throw errors.internal('Voice intro was not saved.');
  return summary(saved);
}

export async function getVoiceIntro(userId: number): Promise<VoiceIntroSummary | null> {
  const row = await getLiveVoiceIntro(userId);
  return row ? summary(row) : null;
}

/** The audio, for its owner only. Null for anyone else, so the caller answers 404. */
export async function readVoiceIntro(
  userId: number,
  id: number,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const row = await getOwnVoiceIntro(userId, id);
  if (!row) return null;
  const bytes = await getPorts().storage.get(row.storageKey);
  return bytes ? { bytes, contentType: row.contentType } : null;
}

export async function deleteVoiceIntro(userId: number): Promise<void> {
  const replaced = await replaceVoiceIntro(userId, null);
  const retiredKeys = replaced === 'over_daily_limit' ? [] : replaced.retiredKeys;
  if (retiredKeys.length === 0) return;
  await removeAudio(retiredKeys);
  await recordAudit({
    actorUserId: userId,
    action: 'voice_intro.deleted',
    subjectType: 'voice_intro',
  });
}
