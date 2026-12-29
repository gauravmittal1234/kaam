import { getConfig } from '@/lib/config';
import { errors, isAppError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { hasSound, isTiedToSpeech, listen } from '@/lib/sound';
import { UNITS_PER_SOUND_SECOND, hasAiBudgetFor, recordAiUse } from '@/modules/ai-spend';
import { audioKindOf } from '@/modules/profile';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { ANSWER_BYTES, MAX_SECONDS, SECONDS_SLACK } from './types';

/**
 * One recording into words. The sound lives in memory for as long as this takes and is written
 * nowhere, so there is nothing to delete afterwards. When it fails the browser still has it.
 */

export const HEAR_TASK = 'practice.hear';

const tidy = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const nothingHeard = () =>
  errors.validation('We heard no words in that. Check your microphone and say it again, or type.');

export async function hearAnswer(input: {
  bytes: Uint8Array;
  contentType: string;
  seconds: number;
}): Promise<{ text: string; seconds: number }> {
  const kind = audioKindOf(input.bytes, input.contentType);
  if (!kind) throw errors.validation('That recording could not be used. Say it again, or type.');
  const most = MAX_SECONDS + SECONDS_SLACK;
  if (input.bytes.length > ANSWER_BYTES || !(input.seconds > 0 && input.seconds <= most)) {
    throw errors.validation(`Keep an answer to ${MAX_SECONDS / 60} minutes.`);
  }
  // Only WebM can be opened here. Safari's own format goes on unheard, held to its size.
  const listened =
    kind.contentType === 'audio/webm' ? await listen(input.bytes, { mostSeconds: most }) : null;
  // Asked to write down silence, an AI can make up words.
  if (kind.contentType === 'audio/webm' && !hasSound(listened)) throw nothingHeard();
  if (!(await hasAiBudgetFor(HEAR_TASK))) {
    throw errors.rateLimited(
      'Rolish has reached its limit for writing down answers today. You can still type yours.',
    );
  }
  const seconds = listened?.seconds ?? input.seconds;
  try {
    const heard = await getPorts().llm.transcribeRecordings({
      task: HEAR_TASK,
      recordings: [{ name: 'answer', audio: input.bytes, mimeType: kind.contentType }],
      languageHint: 'en-IN',
    });
    const segments = heard.answer?.segments ?? [];
    const text = tidy(segments.map((segment) => segment.text).join(' '));
    await recordAiUse({
      task: HEAR_TASK,
      model: getConfig().gemini.fastModel,
      inputUnits: Math.ceil(seconds * UNITS_PER_SOUND_SECOND),
      outputUnits: Math.ceil(text.length / 2),
    });
    // Words where nothing at all sounds like a voice are the AI's, not the person's.
    const isMadeUp =
      listened !== null &&
      listened.speech.length === 0 &&
      segments.every((segment) => !isTiedToSpeech(listened, segment));
    if (!text || isMadeUp) throw nothingHeard();
    return { text, seconds: Math.max(1, Math.round(Math.min(seconds, most))) };
  } catch (error) {
    if (isAppError(error)) throw error;
    const reason = error instanceof LlmError ? error.kind : 'internal';
    getLogger().warn('practice.hear_failed', { reason });
    throw errors.conflict(
      'We could not write that down just now. Your recording is still here: try again, or type.',
    );
  }
}
