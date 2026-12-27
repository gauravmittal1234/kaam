import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import type { Logger } from '@/lib/logger';
import {
  LlmError,
  type LlmAudioRequest,
  type LlmErrorKind,
  type LlmPdfRequest,
  type LlmPort,
  type LlmStructuredRequest,
  type LlmTextRequest,
  type LlmTranscript,
} from '@/ports/llm';
import { buildPrompt, parseOutput } from './prompting';

/**
 * Anthropic's Claude through its official package.
 *
 * - The key goes only to Anthropic's own address, in a header.
 * - Outside text is fenced as data, as in every adapter (see `prompting.ts`).
 * - Structured output is asked for with a JSON schema and checked again here with Zod.
 * - Claude does not take sound. Recordings go to the `audio` adapter.
 * - Logs carry sizes, token counts, timings and outcome only.
 */

const BASE_URL = 'https://api.anthropic.com';
/** Lets Anthropic hand a request its safety filter declined to another Claude model. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/**
 * Claude's thinking counts against the output limit, and so can output it discards while
 * keeping to a schema. Callers say how long the answer may be, so room comes on top.
 */
const ROOM_TOKENS = 8000;
const DEFAULT_ANSWER_TOKENS = 8000;

export interface ClaudeOptions {
  apiKey: string;
  fastModel: string;
  qualityModel: string;
  /** For one call with all its attempts. Default 180 s. */
  timeoutMs?: number;
  /** Extra attempts after the first, for 429, 5xx and dropped connections. Default 2. */
  maxRetries?: number;
  /** Writes down recordings, which Claude cannot. */
  audio?: Pick<LlmPort, 'transcribeAudio'>;
  fetch?: typeof fetch;
  logger?: Logger;
}

type Block = Anthropic.Beta.BetaContentBlockParam;

/** The answer never fitted the schema. Asking again can work. */
class SchemaMiss extends LlmError {
  constructor() {
    super('invalid_output', 'The AI could not fit its answer to the expected shape.');
  }
}

function kindForStatus(status: number): LlmErrorKind {
  if (status === 429) return 'rate_limited';
  // 402 is an account without credit: like a refused key, only the founder can fix it.
  if (status === 401 || status === 402 || status === 403) return 'not_authorised';
  if (status === 408 || status === 409 || status >= 500) return 'unavailable';
  return 'rejected_input';
}

/** What went wrong, without the provider's message: it can echo the input. */
function toLlmError(error: unknown, timedOut: boolean): LlmError {
  if (error instanceof LlmError) return error;
  if (timedOut || error instanceof Anthropic.APIConnectionTimeoutError) {
    return new LlmError('timeout', 'The AI took too long to answer.');
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new LlmError('unavailable', 'The AI service could not be reached.');
  }
  if (error instanceof Anthropic.APIError && typeof error.status === 'number') {
    return new LlmError(
      kindForStatus(error.status),
      `The AI service answered with status ${error.status}.`,
      error.status,
    );
  }
  return new LlmError('unavailable', 'The AI call failed unexpectedly.');
}

export class ClaudeLlm implements LlmPort {
  private readonly client: Anthropic;
  private readonly timeoutMs: number;

  constructor(private readonly options: ClaudeOptions) {
    if (!options.apiKey) throw new Error('ClaudeLlm needs an API key.');
    this.timeoutMs = options.timeoutMs ?? 180_000;
    this.client = new Anthropic({
      apiKey: options.apiKey,
      // Set here so nothing in the environment can send the key, or a resume, elsewhere.
      authToken: null,
      baseURL: BASE_URL,
      maxRetries: options.maxRetries ?? 2,
      // The package's own log can hold prompts.
      logLevel: 'off',
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  }

  async generateText(request: LlmTextRequest): Promise<string> {
    return this.call('text', request, [], undefined);
  }

  async generateStructured<T>(request: LlmStructuredRequest<T>): Promise<T> {
    return parseOutput(await this.call('structured', request, [], request.schema), request.schema);
  }

  async readPdf<T>(request: LlmPdfRequest<T>): Promise<T> {
    const document: Block = {
      type: 'document',
      source: {
        type: 'base64',
        media_type: 'application/pdf',
        data: Buffer.from(request.pdf).toString('base64'),
      },
    };
    return parseOutput(
      await this.call('pdf', request, [document], request.schema, request.pdf.length),
      request.schema,
    );
  }

  async transcribeAudio(request: LlmAudioRequest): Promise<LlmTranscript> {
    if (!this.options.audio) {
      throw new LlmError('not_supported', 'Claude cannot listen to recordings.');
    }
    return this.options.audio.transcribeAudio(request);
  }

  private async call(
    kind: 'text' | 'structured' | 'pdf',
    request: LlmTextRequest,
    leading: Block[],
    schema: z.ZodType | undefined,
    fileBytes?: number,
  ): Promise<string> {
    const { options } = this;
    const strong = request.quality === 'quality';
    const model = strong ? options.qualityModel : options.fastModel;
    const { system, text } = buildPrompt(request);
    const format = schema ? betaZodOutputFormat(schema) : undefined;
    const body: Anthropic.Beta.MessageCreateParamsNonStreaming = {
      model,
      max_tokens: 2 * (request.maxOutputTokens ?? DEFAULT_ANSWER_TOKENS) + ROOM_TOKENS,
      system,
      messages: [{ role: 'user', content: [...leading, { type: 'text', text }] }],
      output_config: {
        effort: strong ? 'medium' : 'low',
        ...(format ? { format: { type: format.type, schema: format.schema } } : {}),
      },
      betas: [FALLBACK_BETA],
      fallbacks: 'default',
    };

    const started = Date.now();
    const fields = {
      task: request.task ?? 'unnamed',
      model,
      kind,
      inputChars: text.length + (request.system?.length ?? 0),
      ...(fileBytes === undefined ? {} : { [`${kind}Bytes`]: fileBytes }),
    };
    const deadline = AbortSignal.timeout(request.timeoutMs ?? this.timeoutMs);
    try {
      const { output, usage, servedBy } = await this.attempt(body, deadline).catch(
        (error: unknown) => {
          if (error instanceof SchemaMiss) return this.attempt(body, deadline);
          throw error;
        },
      );
      // Named units: the logger removes any field with "token" in its name.
      options.logger?.info('llm.call', {
        ...fields,
        outcome: 'ok',
        outputChars: output.length,
        inputUnits: usage.input_tokens,
        outputUnits: usage.output_tokens,
        ...(servedBy === model ? {} : { servedBy }),
        ms: Date.now() - started,
      });
      return output;
    } catch (error) {
      const known = toLlmError(error, deadline.aborted);
      options.logger?.warn('llm.call', {
        ...fields,
        outcome: known.kind,
        status: known.status,
        ms: Date.now() - started,
      });
      throw known;
    }
  }

  /** One answer. The package itself tries again after 429, 5xx and dropped connections. */
  private async attempt(body: Anthropic.Beta.MessageCreateParamsNonStreaming, signal: AbortSignal) {
    // Streamed, so that a long silence while Claude thinks does not drop the connection.
    const message = await this.client.beta.messages.stream(body, { signal }).finalMessage();
    if (message.stop_reason === 'schema_enforcement_failed') throw new SchemaMiss();
    if (message.stop_reason === 'refusal') {
      throw new LlmError('rejected_input', 'The AI declined this request.');
    }
    if (message.stop_reason !== 'end_turn') {
      throw new LlmError('invalid_output', 'The AI did not finish its answer.');
    }
    const texts = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : []));
    // JSON is in the last text block; plain text may be split over several.
    const output = body.output_config?.format ? (texts.at(-1) ?? '') : texts.join('');
    if (!output) throw new LlmError('invalid_output', 'The AI returned an empty answer.');
    return { output, usage: message.usage, servedBy: message.model };
  }
}
