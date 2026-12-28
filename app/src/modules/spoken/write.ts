import { getConfig } from '@/lib/config';
import { inSqlTransaction } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { hasSound, isTiedToSpeech, listen } from '@/lib/sound';
import { UNITS_PER_SOUND_SECOND, hasAiBudgetFor, recordAiUse } from '@/modules/ai-spend';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { cleanDraft, type Answers } from './clean';
import { WRITE_PROMPT, WRITE_SYSTEM, labelFor } from './prompts';
import { finishWriting, listAnswers, loadSet, saveHeard, type AnswerRow } from './queries';
import { WRITE_TASK } from './sets';
import { dropSound } from './sound';
import { aiSpokenSchema, type Failure } from './types';

/**
 * The background job: the recordings of one set are written down in one call, deleted, and the
 * words turned into draft lines in one more. Safe to run again: what is written down is never
 * paid for twice.
 */

export const HEAR_TASK = 'spoken.hear';
const WRITE_MAX_OUTPUT_TOKENS = 4000;
const BODY_MAX_CHARS = 6000;

class Stopped extends Error {
  constructor(readonly failure: Failure) {
    super(`The answers were not written up: ${failure}.`);
  }
}

const tidy = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, BODY_MAX_CHARS);

type Sound = { id: number; name: string; audio: Uint8Array; mimeType: string; seconds: number };

/** Write down what is still only sound, and delete it. */
async function hear(setId: number, answers: AnswerRow[]): Promise<AnswerRow[]> {
  const waiting = answers.filter((answer) => answer.body === null);
  if (waiting.length === 0) return answers;
  const { llm, storage } = getPorts();
  const texts = new Map<number, string>();
  const sounds: Sound[] = [];
  const speechOf = new Map<string, NonNullable<Awaited<ReturnType<typeof listen>>>>();
  for (const answer of waiting) {
    const audio = answer.storageKey ? await storage.get(answer.storageKey) : null;
    const mimeType = answer.contentType ?? '';
    // Only WebM can be opened here. Safari's own format goes on unheard, held to its size.
    const listened = audio && mimeType === 'audio/webm' ? await listen(audio) : null;
    if (!audio || (mimeType === 'audio/webm' && !hasSound(listened))) {
      // Silent, broken or gone: asked to write down silence, an AI can make up words.
      texts.set(answer.id, '');
      continue;
    }
    if (listened) speechOf.set(answer.question, listened);
    const seconds = listened?.seconds ?? answer.seconds ?? 0;
    sounds.push({ id: answer.id, name: answer.question, audio, mimeType, seconds });
  }
  if (sounds.length > 0) {
    const heard = await llm.transcribeRecordings({
      task: HEAR_TASK,
      recordings: sounds.map(({ name, audio, mimeType }) => ({ name, audio, mimeType })),
      languageHint: 'en-IN',
    });
    for (const { id, name } of sounds) {
      const segments = heard[name]?.segments ?? [];
      const listened = speechOf.get(name);
      // Words where nothing at all sounds like a voice are the AI's, not the person's.
      const isMadeUp =
        listened !== undefined && segments.every((segment) => !isTiedToSpeech(listened, segment));
      const isVoice = listened === undefined || listened.speech.length > 0;
      const text = isMadeUp && !isVoice ? '' : tidy(segments.map((it) => it.text).join(' '));
      texts.set(id, text);
    }
  }
  const isKept = await inSqlTransaction((tx) =>
    saveHeard(
      tx,
      setId,
      [...texts].map(([id, text]) => ({ id, text })),
    ),
  );
  await dropSound(waiting.flatMap((answer) => answer.storageKey ?? []));
  if (sounds.length > 0) {
    // After the words are safe: a slip in the counting must not have them paid for twice.
    const written = sounds.reduce((sum, { id }) => sum + (texts.get(id)?.length ?? 0), 0);
    await recordAiUse({
      task: HEAR_TASK,
      model: getConfig().gemini.fastModel,
      inputUnits: Math.ceil(
        sounds.reduce((sum, { seconds }) => sum + seconds, 0) * UNITS_PER_SOUND_SECOND,
      ),
      // About four letters to a unit, and each sentence comes with its times around it.
      outputUnits: Math.ceil(written / 2),
    });
  }
  if (!isKept) return [];
  return answers.map((answer) => ({ ...answer, body: answer.body ?? texts.get(answer.id) ?? '' }));
}

export async function writeUp(
  setId: number,
  { isLastTry = true, signal }: { isLastTry?: boolean; signal?: AbortSignal } = {},
): Promise<void> {
  const set = await loadSet(setId);
  if (set?.status !== 'writing') return;
  try {
    if (!(await hasAiBudgetFor(WRITE_TASK))) throw new Stopped('limit');
    const answers = await hear(setId, await listAnswers(setId));
    if (answers.length === 0 || signal?.aborted) return;
    const said: Answers = Object.fromEntries(
      answers.filter((answer) => answer.body).map((answer) => [answer.question, answer.body]),
    );
    if (Object.keys(said).length === 0) throw new Stopped('silent');
    const written = await getPorts().llm.generateStructured({
      task: WRITE_TASK,
      system: WRITE_SYSTEM,
      prompt: WRITE_PROMPT,
      data: answers
        .filter((answer) => answer.body)
        .map((answer) => ({ label: labelFor(answer.question), text: answer.body as string })),
      schema: aiSpokenSchema,
      maxOutputTokens: WRITE_MAX_OUTPUT_TOKENS,
    });
    const draft = cleanDraft(written, said);
    if (!draft) throw new Stopped('nothing');
    await finishWriting(setId, { status: 'ready', draft });
  } catch (error) {
    if (error instanceof Stopped) {
      await finishWriting(setId, { status: 'failed', failure: error.failure });
      return;
    }
    const kind = error instanceof LlmError ? error.kind : 'internal';
    if (kind === 'internal') getLogger().error('spoken.write_failed', { setId, err: error });
    if (kind === 'over_budget') {
      await finishWriting(setId, { status: 'failed', failure: 'limit' });
      return;
    }
    const isWorthAnother = kind !== 'rejected_input' && kind !== 'not_authorised';
    // The queue waits half a minute, then a minute. The sound stays that long, and an hour at most.
    if (isWorthAnother && !isLastTry) throw error;
    await finishWriting(setId, { status: 'failed', failure: 'service' });
  }
}
