import { getConfig } from '@/lib/config';
import { hasAiBudgetFor, recordAiUse, UNITS_PER_SOUND_SECOND } from '@/modules/ai-spend';
import { LlmError, type LlmTranscript } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import type { Listened } from './sound';

/**
 * The one place where sound becomes words. Everything before it (pieces, consent, limits) and
 * after it (cleaning, notes) does not know who does the writing, so another service, or the
 * person's own computer, can take its place. Decision 823 says why it is the server today.
 */
export interface SpeechToText {
  /** The words of one piece, with times in seconds from its start. Fails with an LlmError. */
  write(audio: Uint8Array, listened: Listened): Promise<LlmTranscript>;
}

const TASK = 'notetaker.transcribe';
/** About how many characters one unit of written answer holds. Two, to count too much. */
const CHARACTERS_PER_UNIT = 2;

export const onServer: SpeechToText = {
  async write(audio, listened) {
    // A day whose limit is used up is an outage: the piece waits, and costs no try.
    if (!(await hasAiBudgetFor(TASK))) {
      throw new LlmError('over_budget', 'The AI limit for today has been reached.');
    }
    const heard = await getPorts().llm.transcribeAudio({
      task: TASK,
      audio,
      mimeType: 'audio/webm',
      languageHint: 'en-IN',
      length: { seconds: listened.seconds, quiet: listened.quiet ?? [] },
    });
    await recordAiUse({
      task: TASK,
      model: getConfig().gemini.fastModel,
      inputUnits: Math.ceil((heard.sentSeconds ?? listened.seconds) * UNITS_PER_SOUND_SECOND),
      outputUnits: Math.ceil(heard.text.length / CHARACTERS_PER_UNIT),
    });
    return heard;
  },
};
