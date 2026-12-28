/**
 * Anthropic's list prices in US dollars per million tokens, read on 27 December 2026 from
 * https://platform.claude.com/docs/en/about-claude/pricing. A web search costs $0.01 on top.
 * Google's, for writing down sound, on 29 December 2026 from https://aistudio.google.com/docs/pricing.
 */
interface Price {
  input: number;
  output: number;
}

const OPUS: Price = { input: 4, output: 20 };
const PRICES: Record<string, Price> = {
  'claude-opus-5-6': OPUS,
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'gemini-helium': { input: 1.5, output: 7.5 },
};
/** Above 100,000 tokens of input, Haiku charges the whole request at five times the price. */
const HAIKU_LONG_INPUT = 100_000;
const HAIKU_LONG_FACTOR = 5;
const SEARCH_MICROS = 10_000;
/** What Google counts for a second of sound (https://aistudio.google.com/docs/audio). */
export const UNITS_PER_SOUND_SECOND = 32;

export interface AiUse {
  task: string;
  model: string;
  inputUnits: number;
  outputUnits: number;
  searches?: number;
}

/** Millionths of a dollar. A model without a known price counts as the dearest we use. */
export function costMicros(use: AiUse): number {
  const price = PRICES[use.model] ?? OPUS;
  const isLong = use.model.startsWith('claude-haiku') && use.inputUnits > HAIKU_LONG_INPUT;
  const units = use.inputUnits * price.input + use.outputUnits * price.output;
  return Math.ceil(units * (isLong ? HAIKU_LONG_FACTOR : 1) + (use.searches ?? 0) * SEARCH_MICROS);
}
