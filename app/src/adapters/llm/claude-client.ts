import Anthropic from '@anthropic-ai/sdk';
import { LlmError, type LlmErrorKind } from '@/ports/llm';

/** What every adapter that talks to Anthropic shares: the connection and its errors. */

const BASE_URL = 'https://api.anthropic.com';
/** Lets Anthropic hand a request its safety filter declined to another Claude model. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** The low-cost models have no such model to hand over to. */
const isLowCost = (model: string) => model.startsWith('claude-haiku');

export function fallbackFor(model: string) {
  return isLowCost(model) ? {} : { betas: [FALLBACK_BETA], fallbacks: 'default' as const };
}

/** How much to think. A low-cost model always thinks at least a little: it is cheap there. */
export function effortFor(model: string, strong: boolean): 'low' | 'medium' {
  return strong || isLowCost(model) ? 'medium' : 'low';
}

/**
 * Claude's thinking counts against the output limit, and so can output it discards while
 * keeping to a schema. Callers say how long the answer may be, so room comes on top. The
 * low-cost model can think at length.
 */
export function thinkingRoom(model: string): number {
  return isLowCost(model) ? 32_000 : 8000;
}

export function claudeClient(options: {
  apiKey: string;
  /** Extra attempts after the first, for 429, 5xx and dropped connections. Default 2. */
  maxRetries?: number;
  fetch?: typeof fetch;
}): Anthropic {
  return new Anthropic({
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

type Usage = Pick<
  Anthropic.Beta.BetaUsage,
  | 'input_tokens'
  | 'output_tokens'
  | 'cache_creation_input_tokens'
  | 'cache_read_input_tokens'
  | 'server_tool_use'
>;

/** Everything sent counts, whether or not Anthropic kept a copy of it for the next turn. */
export function unitsOf(usage: Usage) {
  return {
    inputUnits:
      usage.input_tokens +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0),
    outputUnits: usage.output_tokens,
    searches: usage.server_tool_use?.web_search_requests ?? 0,
  };
}

/**
 * What an answer that was cut off had cost by then. The final count never came, so what did
 * arrive is measured: about three characters to a unit. Null when nothing had started.
 */
export function unitsSoFar(message: Anthropic.Beta.BetaMessage | undefined) {
  if (!message) return null;
  const soFar = unitsOf(message.usage);
  const written = JSON.stringify(message.content).length / 3;
  const looked = message.content.filter((block) => block.type === 'server_tool_use').length;
  return {
    ...soFar,
    outputUnits: Math.max(soFar.outputUnits, Math.ceil(written)),
    searches: Math.max(soFar.searches, looked),
  };
}

function kindForStatus(status: number): LlmErrorKind {
  if (status === 429) return 'rate_limited';
  // 402 is an account without credit: like a refused key, only the founder can fix it.
  if (status === 401 || status === 402 || status === 403) return 'not_authorised';
  if (status === 408 || status === 409 || status >= 500) return 'unavailable';
  return 'rejected_input';
}

/** What went wrong, without the provider's message: it can echo the input. */
export function toLlmError(error: unknown, timedOut: boolean): LlmError {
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
