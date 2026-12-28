import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import type { Logger } from '@/lib/logger';
import type { SpendMeter } from '@/modules/ai-spend';
import {
  LlmError,
  type LlmAudioRequest,
  type LlmHeard,
  type LlmPdfRequest,
  type LlmPort,
  type LlmRecordingsRequest,
  type LlmStructuredRequest,
  type LlmTextRequest,
  type LlmTranscript,
} from '@/ports/llm';
import {
  claudeClient,
  effortFor,
  fallbackFor,
  thinkingRoom,
  toLlmError,
  unitsOf,
  unitsSoFar,
} from './claude-client';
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
  audio?: Pick<LlmPort, 'transcribeAudio' | 'transcribeRecordings'>;
  fetch?: typeof fetch;
  logger?: Logger;
  /** Keeps to the daily limit and notes what each answer cost. */
  spend?: SpendMeter;
}

type Block = Anthropic.Beta.BetaContentBlockParam;

/** The answer never fitted the schema. Asking again can work. */
class SchemaMiss extends LlmError {
  constructor() {
    super('invalid_output', 'The AI could not fit its answer to the expected shape.');
  }
}

export class ClaudeLlm implements LlmPort {
  private readonly client: Anthropic;
  private readonly timeoutMs: number;

  constructor(private readonly options: ClaudeOptions) {
    if (!options.apiKey) throw new Error('ClaudeLlm needs an API key.');
    this.timeoutMs = options.timeoutMs ?? 180_000;
    this.client = claudeClient(options);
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

  async transcribeRecordings(request: LlmRecordingsRequest): Promise<LlmHeard> {
    if (!this.options.audio) {
      throw new LlmError('not_supported', 'Claude cannot listen to recordings.');
    }
    return this.options.audio.transcribeRecordings(request);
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
      max_tokens: 2 * (request.maxOutputTokens ?? DEFAULT_ANSWER_TOKENS) + thinkingRoom(model),
      system,
      messages: [{ role: 'user', content: [...leading, { type: 'text', text }] }],
      output_config: {
        effort: effortFor(model, strong),
        ...(format ? { format: { type: format.type, schema: format.schema } } : {}),
      },
      ...fallbackFor(model),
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
      const { output, usage, servedBy } = await this.attempt(body, fields.task, deadline).catch(
        (error: unknown) => {
          if (error instanceof SchemaMiss) return this.attempt(body, fields.task, deadline);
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
  private async attempt(
    body: Anthropic.Beta.MessageCreateParamsNonStreaming,
    task: string,
    signal: AbortSignal,
  ) {
    // Streamed, so that a long silence while Claude thinks does not drop the connection.
    const { spend } = this.options;
    await spend?.allow(task);
    const stream = this.client.beta.messages.stream(body, { signal });
    const message = await stream.finalMessage().catch(async (error: unknown) => {
      // Cut off, but paid for up to there.
      const units = unitsSoFar(stream.currentMessage);
      if (units) await spend?.record({ task, model: body.model, ...units });
      throw error;
    });
    await spend?.record({ task, model: message.model, ...unitsOf(message.usage) });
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
