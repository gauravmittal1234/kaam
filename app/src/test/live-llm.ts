import { ClaudeLlm } from '@/adapters/llm/claude';
import { GeminiLlm } from '@/adapters/llm/gemini';
import { getConfig } from '@/lib/config';
import { createLogger } from '@/lib/logger';
import type { LlmPort } from '@/ports/llm';

/**
 * The real AI for the live tests, which are skipped unless asked for:
 *
 *   LIVE_LLM=1 npx vitest run <file>          (Claude; or LIVE_LLM=gemini)
 *
 * Needs ANTHROPIC_API_KEY or GEMINI_API_KEY in the root .env; recordings always need Gemini.
 * Each run costs a little money, and sends made-up people and companies only.
 */
const asked = process.env.LIVE_LLM;
export const LIVE_LLM = asked === '1' ? 'claude' : asked;

export function liveLlm(
  onLog: (entry: Record<string, unknown>) => void = () => undefined,
): LlmPort {
  const config = getConfig();
  const { geminiApiKey, anthropicApiKey } = config;
  const logger = createLogger({
    level: 'info',
    secretValues: [geminiApiKey, anthropicApiKey].filter((key) => key !== undefined),
    write: (line) => onLog(JSON.parse(line) as Record<string, unknown>),
  });
  const gemini = geminiApiKey
    ? new GeminiLlm({ apiKey: geminiApiKey, ...config.gemini, logger })
    : undefined;
  if (LIVE_LLM === 'gemini') {
    if (!gemini) throw new Error('GEMINI_API_KEY is not set.');
    return gemini;
  }
  if (!anthropicApiKey) throw new Error('ANTHROPIC_API_KEY is not set.');
  return new ClaudeLlm({
    apiKey: anthropicApiKey,
    ...config.claude,
    ...(gemini ? { audio: gemini } : {}),
    logger,
  });
}
